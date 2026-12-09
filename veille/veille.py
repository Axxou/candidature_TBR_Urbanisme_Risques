"""Veille automatique des sources : détecte les changements et les journalise.

Usage :  python veille/veille.py --verifier     interroge chaque source, affiche ce qu'elle renvoie
         python veille/veille.py --dry-run      compare à l'état enregistré, sans rien écrire
         python veille/veille.py                passage réel (le premier enregistre l'état de départ)
Options : --commune INSEE (répétable), --source CODE (répétable), --declencheur cron|manuel

Pour chaque source active (veille.source) et chaque commune (veille.commune),
la veille relève les objets suivis et une empreinte (sha256) de leurs champs
surveillés, puis la compare à veille.etat :
  nouveau / modifie / disparu -> ligne dans veille.journal, avec a_integrer =
  source.declenche_integration ; etl/integrer.py --depuis-veille réintègre
  ensuite les communes concernées et solde le journal.
Garde-fou : une source qui renvoie soudain une liste vide (panne possible)
est journalisée sans a_integrer, pour ne jamais effacer de données sur une
réponse douteuse. Une erreur d'appel est journalisée (evenement « erreur »).
"""
import argparse
import hashlib
import json
import os
import sys
from collections import defaultdict
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "etl"))

import requests  # noqa: E402

from commun import COMMUNES, connexion  # noqa: E402
from risques import ZONAGE_DROME, ZONAGES_ARDECHE  # noqa: E402

GPU = "https://apicarto.ign.fr/api/gpu"
GEORISQUES = "https://www.georisques.gouv.fr/api/v1/gaspar"
TIMEOUT = 180


def get_json(url, **params):
    r = requests.get(url, params=params, timeout=TIMEOUT)
    r.raise_for_status()
    return json.loads(r.content)


# ----------------------------------------------------------------------------- relevés par source
# Chaque fonction renvoie {cle: {champ: valeur}} pour une commune.

def releve_gpu_commune(insee, ctx):
    feats = get_json(f"{GPU}/municipality", insee=insee)["features"]
    return {insee: feats[0]["properties"]} if feats else {}


def releve_gpu_document(insee, ctx):
    feats = get_json(f"{GPU}/document", partition=f"DU_{insee}")["features"]
    return {f["properties"]["partition"]: f["properties"] for f in feats}


def releve_gpu_sup(insee, ctx):
    contour = ctx["contours"][insee]
    par_partition = defaultdict(lambda: {"idass": set(), "gpu_timestamp": ""})
    for suffixe in ("s", "l", "p"):
        r = requests.post(f"{GPU}/assiette-sup-{suffixe}", json={"geom": contour}, timeout=TIMEOUT)
        r.raise_for_status()
        j = r.json()
        if j.get("totalFeatures") not in (None, len(j["features"])):
            raise RuntimeError(f"assiette-sup-{suffixe} tronquée ({len(j['features'])}/{j['totalFeatures']})")
        for f in j["features"]:
            p = f["properties"]
            d = par_partition[p["partition"]]
            d["idass"].add(p["idass"])
            d["gpu_timestamp"] = max(d["gpu_timestamp"], p.get("gpu_timestamp") or "")
    return {k: {"gpu_timestamp": v["gpu_timestamp"], "nb_assiettes": len(v["idass"])}
            for k, v in par_partition.items()}


def releve_georisques_ppr(insee, ctx):
    res = {}
    for fam in ("pprn", "pprt", "pprm"):
        j = get_json(f"{GEORISQUES}/{fam}", codeInsee=insee, page_size=100)
        if j["totalElements"] != len(j["content"]):
            raise RuntimeError(f"{fam} : pagination non gérée ({j['totalElements']})")
        for p in j["content"]:
            res[p["idGaspar"]] = p
    return res


def releve_ddt_zonage_ppr(insee, ctx):
    if COMMUNES[insee]["dep"] == "26":
        jeux = [ZONAGE_DROME["datagouv"]]
    else:
        jeux = [jeu for id_gaspar, (_, _, jeu) in ZONAGES_ARDECHE.items()
                if insee in ctx["ppr_insee"].get(id_gaspar, ())]
    res = {}
    for jeu in jeux:
        if jeu not in ctx["cache_datagouv"]:
            d = get_json(f"https://www.data.gouv.fr/api/1/datasets/{jeu}/")
            ctx["cache_datagouv"][jeu] = {"last_update": d.get("last_update") or d.get("last_modified"),
                                          "titre": d.get("title")}
        res[jeu] = ctx["cache_datagouv"][jeu]
    return res


def releve_cadastre_etalab(insee, ctx):
    url = ctx["sources"]["cadastre_etalab"]["url_modele"].format(dep=COMMUNES[insee]["dep"], insee=insee)
    r = requests.head(url, allow_redirects=True, timeout=TIMEOUT)
    r.raise_for_status()
    millesime = r.url.split("/etalab-cadastre/")[1].split("/")[0] if "/etalab-cadastre/" in r.url else None
    return {insee: {"millesime": millesime, "last-modified": r.headers.get("Last-Modified"),
                    "content-length": r.headers.get("Content-Length")}}


RELEVES = {
    "gpu_commune": releve_gpu_commune,
    "gpu_document": releve_gpu_document,
    "gpu_sup": releve_gpu_sup,
    "georisques_ppr": releve_georisques_ppr,
    "ddt_zonage_ppr": releve_ddt_zonage_ppr,
    "cadastre_etalab": releve_cadastre_etalab,
}


# ----------------------------------------------------------------------------- comparaison
def empreinte(valeurs: dict) -> str:
    return hashlib.sha256(json.dumps(valeurs, sort_keys=True, ensure_ascii=False, default=str)
                          .encode()).hexdigest()


def comparer(etat: dict, releve: dict) -> list[dict]:
    """etat : {cle: (empreinte, valeurs, disparu)} ; releve : {cle: valeurs}."""
    evenements = []
    for cle, valeurs in releve.items():
        if cle not in etat or etat[cle][2]:
            evenements.append({"evenement": "nouveau", "cle": cle, "avant": None, "apres": valeurs})
        elif etat[cle][0] != empreinte(valeurs):
            avant = etat[cle][1]
            champs = sorted(k for k in set(avant) | set(valeurs) if avant.get(k) != valeurs.get(k))
            evenements.append({"evenement": "modifie", "cle": cle, "avant": avant, "apres": valeurs,
                               "champs": champs})
    for cle, (_, valeurs, disparu) in etat.items():
        if cle not in releve and not disparu:
            evenements.append({"evenement": "disparu", "cle": cle, "avant": valeurs, "apres": None})
    return evenements


def resumer(nom_commune, source_libelle, ev) -> str:
    if ev["evenement"] == "modifie":
        details = "; ".join(f"{c} : {ev['avant'].get(c)} → {ev['apres'].get(c)}" for c in ev["champs"][:3])
        return f"{nom_commune} — {source_libelle} : {ev['cle']} modifié ({details})"[:500]
    verbe = {"nouveau": "nouvel objet", "disparu": "objet disparu"}[ev["evenement"]]
    return f"{nom_commune} — {source_libelle} : {verbe} {ev['cle']}"[:500]


# ----------------------------------------------------------------------------- programme
def contexte(conn, sources):
    contours = dict(conn.execute(
        "select insee, st_asgeojson(st_transform(geom, 4326), 6)::json from cadastre.commune").fetchall())
    ppr_insee = {i: set(ins) for i, ins in conn.execute("select id_gaspar, insee from risques.ppr")}
    return {"contours": contours, "ppr_insee": ppr_insee, "cache_datagouv": {}, "sources": sources}


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    mode = p.add_mutually_exclusive_group()
    mode.add_argument("--verifier", action="store_true", help="afficher ce que renvoie chaque source")
    mode.add_argument("--dry-run", action="store_true", help="comparer sans rien écrire")
    p.add_argument("--commune", action="append", choices=COMMUNES, metavar="INSEE")
    p.add_argument("--source", action="append", choices=RELEVES, metavar="CODE")
    p.add_argument("--declencheur", choices=("cron", "manuel"), default="manuel")
    args = p.parse_args()

    with connexion() as conn:
        sources = {r[0]: {"libelle": r[1], "url_modele": r[2], "champs": r[3], "declenche": r[4]}
                   for r in conn.execute("""select code, libelle, url_modele, champs_suivis,
                       declenche_integration from veille.source where actif order by code""")}
        if args.source:
            sources = {k: v for k, v in sources.items() if k in args.source}
        communes = dict(conn.execute("select insee, nom from veille.commune where actif order by insee"))
        if args.commune:
            communes = {k: v for k, v in communes.items() if k in args.commune}
        ctx = contexte(conn, sources)

        if args.verifier:
            return verifier(sources, communes, ctx)

        reel = not args.dry_run
        passage_id = None
        if reel:
            passage_id = conn.execute(
                "insert into veille.passage (declencheur) values (%s) returning id",
                (args.declencheur,)).fetchone()[0]

        stats = {"verifications": 0, "changements": 0, "erreurs": 0, "a_integrer": 0, "initialisations": 0}
        lignes_rapport = []
        for code, src in sources.items():
            for insee, nom in communes.items():
                stats["verifications"] += 1
                try:
                    brut = RELEVES[code](insee, ctx)
                    releve = {str(k): {c: v.get(c) for c in src["champs"]} for k, v in brut.items()}
                except Exception as e:
                    stats["erreurs"] += 1
                    msg = f"{nom} — {src['libelle']} : erreur d'appel ({type(e).__name__} : {str(e)[:200]})"
                    lignes_rapport.append(("erreur", msg))
                    if reel:
                        conn.execute("""insert into veille.journal (passage_id, source_code, insee,
                            evenement, resume) values (%s, %s, %s, 'erreur', %s)""",
                            (passage_id, code, insee, msg))
                    continue

                etat = {cle: (emp, val, disp) for cle, emp, val, disp in conn.execute(
                    """select cle, empreinte, valeurs, disparu from veille.etat
                       where source_code = %s and insee = %s""", (code, insee))}
                initialisation = not etat
                evenements = [] if initialisation else comparer(etat, releve)
                reponse_douteuse = bool(etat) and not releve  # tout a « disparu » d'un coup
                if initialisation:
                    stats["initialisations"] += 1

                with conn.transaction():
                    for ev in evenements:
                        a_integrer = src["declenche"] and not reponse_douteuse
                        resume = resumer(nom, src["libelle"], ev)
                        if reponse_douteuse:
                            resume += " [réponse vide de la source : à vérifier avant réintégration]"
                        stats["changements"] += 1
                        stats["a_integrer"] += a_integrer
                        lignes_rapport.append((ev["evenement"], resume))
                        if reel:
                            conn.execute("""insert into veille.journal (passage_id, source_code, insee,
                                cle, evenement, champs_modifies, avant, apres, resume, a_integrer)
                                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                                (passage_id, code, insee, ev["cle"], ev["evenement"], ev.get("champs"),
                                 json.dumps(ev["avant"], default=str) if ev["avant"] else None,
                                 json.dumps(ev["apres"], default=str) if ev["apres"] else None,
                                 resume, a_integrer))
                    if reel:
                        for cle, valeurs in releve.items():
                            conn.execute("""
                                insert into veille.etat (source_code, insee, cle, empreinte, valeurs)
                                values (%s, %s, %s, %s, %s)
                                on conflict (source_code, insee, cle) do update set
                                    derniere_verif = now(), disparu = false, valeurs = excluded.valeurs,
                                    dernier_changement = case when veille.etat.empreinte <> excluded.empreinte
                                        or veille.etat.disparu then now() else veille.etat.dernier_changement end,
                                    empreinte = excluded.empreinte""",
                                (code, insee, cle, empreinte(valeurs), json.dumps(valeurs, default=str)))
                        disparus = [ev["cle"] for ev in evenements if ev["evenement"] == "disparu"]
                        if disparus:
                            conn.execute("""update veille.etat set disparu = true, dernier_changement = now()
                                where source_code = %s and insee = %s and cle = any(%s)""",
                                (code, insee, disparus))
                print(f"  {code:16} {insee} {nom:22} {len(releve):>3} objet(s)"
                      + ("  [état de départ]" if initialisation else f"  {len(evenements)} changement(s)"))

        statut = ("echec" if stats["erreurs"] == stats["verifications"] else
                  "partiel" if stats["erreurs"] else "ok")
        if reel:
            conn.execute("""update veille.passage set fin = now(), statut = %s, initialisation = %s,
                nb_verifications = %s, nb_changements = %s, nb_erreurs = %s, message = %s where id = %s""",
                (statut, stats["initialisations"] == stats["verifications"] - stats["erreurs"],
                 stats["verifications"], stats["changements"], stats["erreurs"],
                 f"{stats['a_integrer']} changement(s) à intégrer", passage_id))

    rapport(args, statut, stats, lignes_rapport, passage_id)
    return 1 if statut == "echec" else 0


def verifier(sources, communes, ctx) -> int:
    """Interroge chaque source pour la première commune (ou celles demandées) et
    signale les champs suivis absents de la réponse."""
    problemes = 0
    for code, src in sources.items():
        for insee, nom in list(communes.items())[: (None if len(communes) < len(COMMUNES) else 1)]:
            try:
                brut = RELEVES[code](insee, ctx)
            except Exception as e:
                print(f"KO  {code} {insee} : {type(e).__name__} : {e}")
                problemes += 1
                continue
            presents = set().union(*(v.keys() for v in brut.values())) if brut else set()
            manquants = [c for c in src["champs"] if c not in presents]
            print(f"{'OK ' if not manquants and brut else 'KO '} {code:16} {insee} {nom:22} "
                  f"{len(brut):>3} objet(s)" + (f"  champs absents : {manquants}" if manquants else ""))
            if brut:
                cle, v = next(iter(brut.items()))
                print(f"      ex. {cle} : {json.dumps({c: v.get(c) for c in src['champs']}, ensure_ascii=False, default=str)[:200]}")
            problemes += bool(manquants) or not brut
    print(f"\n{problemes} problème(s)")
    return 1 if problemes else 0


def rapport(args, statut, stats, lignes, passage_id) -> None:
    titre = ("Simulation (dry-run)" if args.dry_run else f"Passage n° {passage_id}")
    texte = [f"## Veille des sources — {titre} — {datetime.now():%d/%m/%Y %H:%M}", "",
             f"Statut : **{statut}** · {stats['verifications']} vérifications · "
             f"{stats['changements']} changement(s) · {stats['a_integrer']} à intégrer · "
             f"{stats['erreurs']} erreur(s)"
             + (f" · {stats['initialisations']} état(s) de départ "
                f"{'à enregistrer' if args.dry_run else 'enregistré(s)'}" if stats["initialisations"] else ""),
             ""]
    if lignes:
        texte += ["| Événement | Détail |", "|---|---|"] + [f"| {e} | {d.replace('|', '/')} |" for e, d in lignes]
    else:
        texte.append("Aucun changement détecté.")
    print("\n" + "\n".join(texte))
    # Rapport affiché dans l'onglet « Summary » de GitHub Actions
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as f:
            f.write("\n".join(texte) + "\n")
        for e, d in lignes:
            if e == "erreur":
                print(f"::warning title=Veille::{d}")


if __name__ == "__main__":
    sys.exit(main())

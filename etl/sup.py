"""Intégration des servitudes d'utilité publique (SUP) depuis l'API Carto GPU.

Usage :  python etl/sup.py

Une servitude dépasse souvent les limites communales (PPRi, ligne électrique,
abords de monument) : l'intégration porte donc toujours sur tout le périmètre.
  1. assiettes (surf, lin, pct) intersectant le contour de chaque commune
     (cadastre.commune, chargé par etl/cadastre.py), dédoublonnées par
     (partition, idass) : une idass n'est unique qu'au sein de sa partition ;
  2. actes des servitudes concernées (api/gpu/acte-sup, filtré par partition),
     reliés aux assiettes par (partition, fichier) ;
  3. rattachement aux communes qui contiennent au moins 1 % de l'assiette
     ou au moins 1 ha (surfaces), ou plus de 1 m (lignes) : un seuil relatif,
     car le PPRi de Châteauneuf compte des assiettes de quelques m², alors que
     les débords de calage le long du Rhône atteignent 0,8 ha. Les assiettes
     rattachées à aucune commune sont écartées.
Remplacement complet en une seule transaction.
"""
import time
from collections import Counter
from datetime import date

import geopandas as gpd
import requests
import shapely
from psycopg.types.json import Jsonb

from commun import COMMUNES, SRID, connexion

API = "https://apicarto.ign.fr/api/gpu"
ASSIETTES = {"assiette-sup-s": "surf", "assiette-sup-l": "lin", "assiette-sup-p": "pct"}


def vide_en_null(v):
    return None if v is None or v == "" or v != v else v


def date_cnig(v) -> date | None:
    v = vide_en_null(v)
    try:
        return date(int(v[:4]), int(v[4:6]), int(v[6:8])) if v else None
    except (ValueError, TypeError):
        return None


def tout_recu(j: dict, quoi: str) -> list:
    """Vérifie que l'API n'a rien tronqué (elle plafonne certaines réponses à 5000)."""
    feats = j.get("features", [])
    if j.get("totalFeatures") not in (None, len(feats)):
        raise RuntimeError(f"{quoi} : {len(feats)} objets reçus sur {j['totalFeatures']}")
    return feats


def idsup_de(identifiant: str | None) -> str | None:
    """idgen 'AC1-172014607-1906272840-1' ou idacte '...-1' -> idsup (sans le dernier segment)."""
    return identifiant.rsplit("-", 1)[0] if identifiant and "-" in identifiant else None


def telecharger(conn) -> tuple[list, dict]:
    contours = conn.execute(
        "select insee, st_asgeojson(st_transform(geom, 4326), 7)::json from cadastre.commune "
        "where insee = any(%s)", (list(COMMUNES),)).fetchall()
    if len(contours) != len(COMMUNES):
        raise RuntimeError("contours manquants dans cadastre.commune : lancer d'abord etl/cadastre.py --tout")

    assiettes = {}  # (partition, idass) -> (feature, forme)
    for insee, contour in contours:
        for point_acces, forme in ASSIETTES.items():
            r = requests.post(f"{API}/{point_acces}", json={"geom": contour}, timeout=300)
            r.raise_for_status()
            for f in tout_recu(r.json(), f"{point_acces} {insee}"):
                p = f["properties"]
                assiettes.setdefault((p["partition"], p["idass"]), (f, forme))

    # Jointure assiette -> acte par (partition, fichier) : idacte et idgen ne
    # suivent pas la même convention selon les gestionnaires (AC1, A4)
    fichiers = {(f["properties"]["partition"], f["properties"]["fichier"]) for f, _ in assiettes.values()}
    actes = {}
    for partition in sorted({f["properties"]["partition"] for f, _ in assiettes.values()}):
        # acte-sup ignore le filtre géométrique : on filtre par partition puis par servitude
        r = requests.get(f"{API}/acte-sup", params={"partition": partition}, timeout=300)
        r.raise_for_status()
        for f in tout_recu(r.json(), f"acte-sup {partition}"):
            p = f["properties"]
            if (p["partition"], p["fichier"]) in fichiers:
                actes.setdefault((p["partition"], p["idacte"]), p)
    return list(assiettes.values()), actes


def integrer(conn) -> dict:
    t0 = time.perf_counter()
    assiettes, actes = telecharger(conn)

    gdf = gpd.GeoDataFrame.from_features([f for f, _ in assiettes], crs=4326).to_crs(SRID)
    gdf["forme"] = [forme for _, forme in assiettes]

    with conn.transaction():
        conn.execute("delete from sup.assiette")
        conn.execute("delete from sup.acte")

        with conn.cursor().copy("""
            copy sup.acte (idacte, idsup, suptype, nomact, typeact, datedecis, datepub,
                fichier, partition, attributs, source, date_source) from stdin""") as cp:
            for p in actes.values():
                cp.write_row((p["idacte"], idsup_de(p["idacte"]),
                              p["partition"].rsplit("_", 1)[-1].lower(),
                              vide_en_null(p.get("nomacte")), vide_en_null(p.get("typeacte")),
                              date_cnig(p.get("datedecis")), date_cnig(p.get("datepub")),
                              vide_en_null(p.get("fichier")), p["partition"], Jsonb(p),
                              f"API Carto GPU - {p['partition']}",
                              date.fromisoformat(p["gpu_timestamp"][:10])))

        with conn.cursor().copy("""
            copy sup.assiette (idass, idgen, idsup, suptype, nomsuplitt, nomass, typeass,
                fichier, forme, partition, geom, attributs, source, date_source) from stdin""") as cp:
            for _, a in gdf.iterrows():
                props = {k: vide_en_null(v) for k, v in a.items() if k not in ("geometry", "forme")}
                cp.write_row((a["idass"], vide_en_null(a["idgen"]), idsup_de(vide_en_null(a["idgen"])),
                              a["suptype"].lower(), vide_en_null(a.get("nomsuplitt")),
                              vide_en_null(a.get("nomass")), vide_en_null(a.get("typeass")),
                              vide_en_null(a.get("fichier")), a["forme"], a["partition"],
                              shapely.to_wkb(shapely.set_srid(a.geometry, SRID), hex=True, include_srid=True),
                              Jsonb(props), f"API Carto GPU - {a['partition']}",
                              date.fromisoformat(a["gpu_timestamp"][:10])))

        # Rattachement aux communes (géométries réparées le temps du calcul)
        conn.execute("""
            update sup.assiette a set insee = (
                select array_agg(c.insee order by c.insee) from cadastre.commune c
                cross join lateral (select st_makevalid(a.geom) g) v
                where st_intersects(c.geom, a.geom)
                  and case a.forme
                        when 'surf' then st_area(st_intersection(c.geom, v.g))
                                         >= least(0.01 * st_area(v.g), 10000)
                        when 'lin'  then st_length(st_intersection(c.geom, a.geom)) > 1
                        else true end)""")
        ecartees = conn.execute(
            "delete from sup.assiette where insee is null returning idass").fetchall()

    stats = conn.execute("""
        select count(*), count(distinct (partition, fichier)), count(*) filter (where not st_isvalid(geom)),
               (select count(*) from sup.acte),
               (select count(*) from sup.assiette a where not exists (
                  select 1 from sup.acte t where t.partition = a.partition and t.fichier = a.fichier))
        from sup.assiette""").fetchone()
    return {"recues": len(gdf), "ecartees": len(ecartees), "assiettes": stats[0],
            "servitudes": stats[1], "invalides": stats[2], "actes": stats[3],
            "assiettes_sans_acte": stats[4], "duree_s": round(time.perf_counter() - t0, 1)}


if __name__ == "__main__":
    with connexion() as conn:
        r = integrer(conn)
        print(f"Assiettes reçues {r['recues']} (dédoublonnées), écartées (simple contact) {r['ecartees']}, "
              f"chargées {r['assiettes']} pour {r['servitudes']} servitudes ; actes {r['actes']} ; "
              f"assiettes sans acte {r['assiettes_sans_acte']} ; géométries invalides {r['invalides']}  "
              f"({r['duree_s']} s)\n")
        for insee, nom in ((k, v["nom"]) for k, v in COMMUNES.items()):
            types = Counter(t for (t,) in conn.execute(
                "select suptype from sup.assiette where %s = any(insee)", (insee,)))
            print(f"{insee} {nom:22} {sum(types.values()):>3} assiettes  {dict(sorted(types.items()))}")

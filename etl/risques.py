"""Intégration des plans de prévention des risques (PPR).

Usage :  python etl/risques.py

  1. Procédures : API Géorisques v1 (gaspar/pprn, pprt, pprm filtrés par
     codeInsee, puis détail de chaque procédure) -> risques.ppr.
  2. Zonages réglementaires (standard COVADIS N_ZONE_REG_PPRN) -> risques.zone_ppr :
       - Drôme : WFS départemental de la DDT 26 (Géo-IDE), limité à l'emprise ;
       - Ardèche : un jeu par PPR publié par la DDT 07 sur open-datara,
         récupéré par son flux ATOM (archive ZIP contenant un GeoJSON).
     Seules les zones des PPR du périmètre qui touchent une commune du
     périmètre sont conservées.
Comme pour les SUP, un PPR dépasse souvent une commune : tout le périmètre
est réintégré en une seule transaction.
"""
import io
import json
import time
import zipfile
from datetime import date, datetime

import geopandas as gpd
import requests
import shapely
from psycopg.types.json import Jsonb

from commun import COMMUNES, SRID, connexion

GEORISQUES = "https://www.georisques.gouv.fr/api/v1/gaspar"
FAMILLES = {"pprn": "PPRN", "pprt": "PPRT", "pprm": "PPRM"}

# Zonages : une source par département. « datagouv » sert à dater la donnée
# (dernière mise à jour du jeu) et à la veille.
ZONAGE_DROME = {
    "libelle": "DDT 26 - Zonages réglementaires des PPRN de la Drôme (WFS Géo-IDE)",
    "datagouv": "660bf82e9e76dbf89000c513",
    "wfs": ("https://ogc.geo-ide.developpement-durable.gouv.fr/wxs?map=/opt/data/stack/"
            "mapfiles/1.4/org_37990/dbbef539-ceef-42e3-8f68-577776d3bf3f.internet.map"),
    "couche": "ms:N_ZONE_REG_PPRN_S_026",
}
ZONAGES_ARDECHE = {  # id_gaspar -> (uuid de la fiche open-datara, couche, jeu data.gouv)
    "07DDT20100011": ("6d72b831-a961-483d-9336-9bbf3b884ad0", "n_zone_reg_pprn_20100011_s_007", "6af34e5325abdb06966cc9c2"),
    "07DDT20080017": ("6bfea616-364b-4a77-8d7c-8b8b67fd3445", "n_zone_reg_pprn_20080017_s007",  "6af34e5325abdb06966cc9c1"),
    "07DDT20140016": ("187e5c64-29a2-45a3-a776-3c7289b1fcc7", "n_zone_reg_pprn_20140016_s_007", "6af34e4225abdb06966cc997"),
    "07DDT20160004": ("92234eec-5eec-4954-a935-d02344dc1d7a", "n_zone_reg_pprn_20160004_s_007", "6af34e5e25abdb06966cc9dc"),
}
ATOM = "https://catalogue.open-datara.fr/rss/atomfeed/atomdata/{uuid}"

# Type de réglementation (nomenclature Géorisques / COVADIS) -> couleur usuelle
COULEUR_TYPEREG = {"01": "blanc", "02": "bleu", "03": "rouge", "04": "rouge"}


# ----------------------------------------------------------------------------- utilitaires
def get_json(url: str, **params):
    r = requests.get(url, params=params, timeout=300)
    r.raise_for_status()
    return json.loads(r.content)  # décodage UTF-8 explicite (en-tête charset absent)


def date_fr(v) -> date | None:
    """'28/02/2013' -> date."""
    try:
        return datetime.strptime(v, "%d/%m/%Y").date() if v else None
    except ValueError:
        return None


def nettoyer(v):
    """Les données COVADIS de l'Ardèche ont des champs complétés d'espaces."""
    if isinstance(v, str):
        v = v.strip()
        return v or None
    return None if v is None or v != v else v


def maj_datagouv(jeu: str) -> date | None:
    """Date de dernière mise à jour d'un jeu sur data.gouv.fr."""
    d = get_json(f"https://www.data.gouv.fr/api/1/datasets/{jeu}/")
    v = d.get("last_update") or d.get("last_modified")
    return date.fromisoformat(v[:10]) if v else None


def multipolygone(g):
    if g is None or g.is_empty:
        return None
    if g.geom_type == "Polygon":
        return shapely.MultiPolygon([g])
    if g.geom_type == "MultiPolygon":
        return g
    polys = [p for p in getattr(g, "geoms", []) if p.geom_type in ("Polygon", "MultiPolygon")]
    return multipolygone(shapely.union_all(polys)) if polys else None


# ----------------------------------------------------------------------------- procédures
def procedures() -> dict:
    """id_gaspar -> {famille, libelle, insee, detail} pour les PPR du périmètre."""
    pprs = {}
    for insee in COMMUNES:
        for fam in FAMILLES:
            j = get_json(f"{GEORISQUES}/{fam}", codeInsee=insee, page_size=100)
            if j["totalElements"] != len(j["content"]):
                raise RuntimeError(f"{fam} {insee} : pagination non gérée ({j['totalElements']} PPR)")
            for p in j["content"]:
                pprs.setdefault(p["idGaspar"], {"famille": fam, "liste": p, "insee": set()})["insee"].add(insee)
    for id_gaspar, p in pprs.items():
        p["detail"] = get_json(f"{GEORISQUES}/{p['famille']}/{id_gaspar}")
    return pprs


def resumer(detail: dict, insee_perimetre: set) -> dict:
    """Dates, aléas, état et lien à partir du détail Géorisques (communes du périmètre)."""
    aleas, prescr, appro, abrog, anticip, liens = set(), [], [], [], [], []
    for c in detail.get("communes") or []:
        if c.get("codeInsee") not in insee_perimetre:
            continue
        if c.get("lienPpr"):
            liens.append(c["lienPpr"])
        for a in c.get("aleas") or []:
            aleas.add(a["libelle"])
            prescr.append(date_fr(a.get("datePrescription")))
            appro.append(date_fr(a.get("dateApprobation")))
            abrog.append(date_fr(a.get("dateAbrog")) or date_fr(a.get("dateDeprescription")))
            anticip.append(date_fr(a.get("dateAppliAnt")))
    prescr, appro, abrog, anticip = ([d for d in x if d] for x in (prescr, appro, abrog, anticip))
    etat = ("abrogé" if abrog and len(abrog) >= len(appro or [1]) else
            "approuvé" if appro else
            "appliqué par anticipation" if anticip else
            "prescrit" if prescr else "inconnu")
    return {"risques": sorted(aleas) or None,
            "date_prescription": min(prescr) if prescr else None,
            "date_approbation": max(appro) if appro else None,
            "etat": etat, "lien": liens[0] if liens else None}


# ----------------------------------------------------------------------------- zonages
def zonage_drome(conn, ids: set) -> tuple[gpd.GeoDataFrame, date | None]:
    emprise = conn.execute("select st_xmin(e), st_ymin(e), st_xmax(e), st_ymax(e) "
                           "from (select st_extent(geom) e from cadastre.commune) t").fetchone()
    r = requests.get(ZONAGE_DROME["wfs"], timeout=300, params={
        "SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
        "TYPENAMES": ZONAGE_DROME["couche"], "SRSNAME": f"EPSG:{SRID}",
        "BBOX": ",".join(f"{v:.0f}" for v in emprise) + f",EPSG:{SRID}"})
    r.raise_for_status()
    g = gpd.read_file(io.BytesIO(r.content))
    g.columns = [c.lower() if c != "geometry" else c for c in g.columns]
    g = g[g["id_gaspar"].map(nettoyer).isin(ids)].copy()
    g["_source"] = ZONAGE_DROME["libelle"]
    return g, maj_datagouv(ZONAGE_DROME["datagouv"])


def zonage_ardeche(id_gaspar: str) -> tuple[gpd.GeoDataFrame, date | None]:
    uuid, couche, jeu = ZONAGES_ARDECHE[id_gaspar]
    r = requests.get(ATOM.format(uuid=uuid), timeout=300, params={
        "format": "json", "srs": str(SRID), "emprise": "-1", "territoire_type": "",
        "couchd_emplacement_stockage": couche, "bTerritoire": "0", "couche_type_stockage": "1"})
    r.raise_for_status()
    z = zipfile.ZipFile(io.BytesIO(r.content))
    fichier = next(n for n in z.namelist() if n.lower().endswith((".json", ".geojson")))
    g = gpd.read_file(io.BytesIO(z.read(fichier)))
    if g.crs is None:
        g = g.set_crs(SRID)
    g = g.to_crs(SRID)
    g["_source"] = f"DDT 07 - {couche} (open-datara)"
    return g, maj_datagouv(jeu)


# ----------------------------------------------------------------------------- intégration
def integrer(conn) -> dict:
    t0 = time.perf_counter()
    perimetre = set(COMMUNES)
    pprs = procedures()

    zonages = []  # (GeoDataFrame, date_source)
    drome = {i for i in pprs if i.startswith("26")}
    if drome:
        zonages.append(zonage_drome(conn, drome))
    for id_gaspar in pprs:
        if id_gaspar in ZONAGES_ARDECHE:
            zonages.append(zonage_ardeche(id_gaspar))
    sans_source = sorted(i for i in pprs if not i.startswith("26") and i not in ZONAGES_ARDECHE)

    rapport = {"ppr": len(pprs), "sans_source_zonage": sans_source, "ecartees": 0, "inconnues": set()}
    with conn.transaction():
        conn.execute("delete from risques.ppr")  # cascade sur risques.zone_ppr

        for id_gaspar, p in pprs.items():
            s = resumer(p["detail"], perimetre)
            conn.execute("""
                insert into risques.ppr (id_gaspar, famille, libelle, risques, etat,
                    date_prescription, date_approbation, insee, url_reglement, attributs,
                    source, date_source)
                values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
                (id_gaspar, FAMILLES[p["famille"]], p["liste"]["libPpr"].strip(), s["risques"],
                 s["etat"], s["date_prescription"], s["date_approbation"], sorted(p["insee"]),
                 s["lien"], Jsonb(p["detail"]), f"Géorisques API v1 - gaspar/{p['famille']}",
                 date_fr(p["liste"].get("dateModification"))))

        with conn.cursor().copy("""
            copy risques.zone_ppr (id_gaspar, codezone, nomzone, typereg, couleur_reg, alea,
                geom, attributs, source, date_source) from stdin""") as cp:
            for gdf, date_source in zonages:
                for _, z in gdf.iterrows():
                    id_gaspar = nettoyer(z.get("id_gaspar"))
                    geom = multipolygone(z.geometry)
                    if id_gaspar not in pprs:
                        rapport["inconnues"].add(id_gaspar)
                        continue
                    if geom is None:
                        rapport["ecartees"] += 1
                        continue
                    typereg = nettoyer(z.get("typereg"))
                    props = {k: nettoyer(v) for k, v in z.items() if k not in ("geometry", "_source")}
                    cp.write_row((id_gaspar, nettoyer(z.get("codezone")), nettoyer(z.get("nom")),
                                  typereg, COULEUR_TYPEREG.get(typereg, "autre"),
                                  None, shapely.to_wkb(shapely.set_srid(geom, SRID), hex=True, include_srid=True),
                                  Jsonb(props), z["_source"], date_source))

        # Zones des PPR du périmètre situées hors des six communes
        hors = conn.execute("""
            delete from risques.zone_ppr z where not exists (
                select 1 from cadastre.commune c where st_intersects(c.geom, z.geom))
            returning id""").fetchall()
        # Lien vers le règlement fourni par la DDT, à défaut de celui de Géorisques
        conn.execute("""
            update risques.ppr p set url_reglement = coalesce(z.urlfic, p.url_reglement)
            from (select id_gaspar, min(attributs->>'urlfic') urlfic from risques.zone_ppr
                  where attributs->>'urlfic' like 'http%%' group by 1) z
            where z.id_gaspar = p.id_gaspar""")

    rapport["hors_perimetre"] = len(hors)
    rapport["duree_s"] = round(time.perf_counter() - t0, 1)
    return rapport


if __name__ == "__main__":
    with connexion() as conn:
        r = integrer(conn)
        print(f"{r['ppr']} PPR ; zones hors périmètre retirées : {r['hors_perimetre']} ; "
              f"géométries vides : {r['ecartees']} ; id_gaspar inconnus : {sorted(r['inconnues']) or 'aucun'}"
              f" ({r['duree_s']} s)")
        if r["sans_source_zonage"]:
            print("PPR sans source de zonage configurée :", r["sans_source_zonage"])
        print()
        for row in conn.execute("""
            select p.id_gaspar, p.libelle, p.etat, p.date_approbation, p.insee,
                   count(z.id), count(z.id) filter (where z.couleur_reg = 'rouge'),
                   count(z.id) filter (where z.couleur_reg = 'bleu'),
                   count(z.id) filter (where not st_isvalid(z.geom))
            from risques.ppr p left join risques.zone_ppr z using (id_gaspar)
            group by 1, 2, 3, 4, 5 order by 1"""):
            i, lib, etat, appro, insee, n, rouge, bleu, inval = row
            print(f"{i:17} {lib[:28]:28} {etat:10} {str(appro or ''):10} {','.join(insee):24} "
                  f"zones {n:>4} (rouges {rouge:>3}, bleues {bleu:>3}, invalides {inval})")

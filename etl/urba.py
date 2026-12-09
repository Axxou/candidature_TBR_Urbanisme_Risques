"""Intégration des documents d'urbanisme depuis l'API Carto GPU.

Usage :  python etl/urba.py --commune 26198
         python etl/urba.py --tout

Pour chaque commune :
  1. statut RNU (api/gpu/municipality) -> urba.statut_commune ;
  2. document publié DU_<insee> (api/gpu/document) -> urba.doc_urba ;
  3. zonage, prescriptions et informations (surf, lin, pct) de la partition.
Le document et ses objets sont remplacés en une seule transaction (la
suppression du document supprime en cascade ses zones, prescriptions et
informations).
"""
import argparse
import re
import time
from datetime import date

import geopandas as gpd
import requests
import shapely
from psycopg.types.json import Jsonb

from commun import COMMUNES, SRID, connexion

API = "https://apicarto.ign.fr/api/gpu"
PAGE_DOCUMENT = "https://www.geoportail-urbanisme.gouv.fr/document/by-id/{gpu_doc_id}"

# Classes GPU -> (table, forme)
CLASSES = {
    "prescription-surf": ("urba.prescription", "surf"),
    "prescription-lin":  ("urba.prescription", "lin"),
    "prescription-pct":  ("urba.prescription", "pct"),
    "info-surf":         ("urba.information",  "surf"),
    "info-lin":          ("urba.information",  "lin"),
    "info-pct":          ("urba.information",  "pct"),
}
DIMENSION = {"surf": 2, "lin": 1, "pct": 0}


# ----------------------------------------------------------------------------- utilitaires
def appeler(point_acces: str, **params) -> dict:
    r = requests.get(f"{API}/{point_acces}", params=params, timeout=180)
    r.raise_for_status()
    return r.json()


def objets(point_acces: str, partition: str) -> gpd.GeoDataFrame:
    """Tous les objets d'une classe pour une partition, en EPSG:2154."""
    j = appeler(point_acces, partition=partition)
    feats = j.get("features", [])
    # L'API ignore _limit/_start sur ce filtre et renvoie tout : on vérifie
    # qu'aucun objet ne manque plutôt que de tronquer en silence.
    total = j.get("totalFeatures")
    if total is not None and total != len(feats):
        raise RuntimeError(f"{point_acces} {partition} : {len(feats)} objets reçus sur {total}")
    if not feats:
        return gpd.GeoDataFrame(geometry=[], crs=SRID)
    return gpd.GeoDataFrame.from_features(feats, crs=4326).to_crs(SRID)


def vide_en_null(v):
    """'' et NaN -> None ; le reste inchangé."""
    if v is None or v == "" or v != v:
        return None
    return v


def date_cnig(v) -> date | None:
    """'AAAAMMJJ' (format CNIG) -> date."""
    v = vide_en_null(v)
    if v is None:
        return None
    try:
        return date(int(v[:4]), int(v[4:6]), int(v[6:8]))
    except (ValueError, TypeError):
        return None


def proprietes(row) -> dict:
    """Propriétés brutes de l'objet GPU (sans la géométrie), pour la colonne attributs."""
    return {k: vide_en_null(v) for k, v in row.items() if k != "geometry"}


def ewkb(geom) -> str:
    return shapely.to_wkb(shapely.set_srid(geom, SRID), hex=True, include_srid=True)


# ----------------------------------------------------------------------------- intégration
def integrer(conn, insee: str) -> dict:
    t0 = time.perf_counter()
    partition = f"DU_{insee}"
    rapport = {"partition": partition, "ecartes": []}

    commune = appeler("municipality", insee=insee)["features"]
    est_rnu = bool(commune and commune[0]["properties"]["is_rnu"])
    docs = [f["properties"] for f in appeler("document", partition=partition)["features"]]
    if len(docs) > 1:
        raise RuntimeError(f"{partition} : {len(docs)} documents renvoyés, un seul attendu")
    doc = docs[0] if docs else None

    # Téléchargements avant d'ouvrir la transaction (la base reste disponible pendant ce temps)
    zones = objets("zone-urba", partition) if doc else None
    autres = {cls: objets(cls, partition) for cls in CLASSES} if doc else {}

    with conn.transaction():
        conn.execute("""
            insert into urba.statut_commune (insee, est_rnu, partition, date_source)
            values (%s, %s, %s, current_date)
            on conflict (insee) do update set est_rnu = excluded.est_rnu,
                partition = excluded.partition, date_source = excluded.date_source,
                date_integration = now()""",
            (insee, est_rnu, partition if doc else None))
        conn.execute("delete from urba.doc_urba where partition = %s", (partition,))
        if doc is None:
            rapport.update(est_rnu=est_rnu, document=None)
            return rapport

        idurba = doc["name"]
        m = re.search(r"_(\d{8})$", idurba)
        datappro = date_cnig(m.group(1)) if m else None
        date_source = date.fromisoformat(doc["gpu_timestamp"][:10])
        source = f"API Carto GPU - {idurba}"

        conn.execute("""
            insert into urba.doc_urba (partition, idurba, typedoc, datappro, urlreg, insee,
                gpu_id, gpu_statut, gpu_timestamp, attributs, source, date_source)
            values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""",
            (partition, idurba, doc["du_type"], datappro,
             PAGE_DOCUMENT.format(gpu_doc_id=doc["gpu_doc_id"]), [insee],
             doc["gpu_doc_id"], doc["gpu_status"], doc["gpu_timestamp"],
             Jsonb(doc), source, date_source))

        # Zonage
        with conn.cursor().copy("""
            copy urba.zone_urba (partition, idurba, idzone, libelle, libelong, typezone,
                destdomi, nomfic, urlfic, insee, datappro, datvalid, geom, attributs,
                source, date_source) from stdin""") as cp:
            for _, z in zones.iterrows():
                g = z.geometry
                if g.geom_type == "Polygon":
                    g = shapely.MultiPolygon([g])
                if g.geom_type != "MultiPolygon":
                    rapport["ecartes"].append(("zone-urba", z.get("gid"), g.geom_type))
                    continue
                cp.write_row((partition, idurba, vide_en_null(z.get("idzone")),
                              vide_en_null(z.get("libelle")) or "(sans libellé)",
                              vide_en_null(z.get("libelong")),
                              vide_en_null(z.get("typezone")) or "?",
                              vide_en_null(z.get("destdomi")), vide_en_null(z.get("nomfic")),
                              vide_en_null(z.get("urlfic")), insee,
                              date_cnig(z.get("datappro")) or datappro, date_cnig(z.get("datvalid")),
                              ewkb(g), Jsonb(proprietes(z)), source, date_source))

        # Prescriptions et informations
        for cls, gdf in autres.items():
            table, forme = CLASSES[cls]
            code = "typepsc" if table == "urba.prescription" else "typeinf"
            with conn.cursor().copy(f"""
                copy {table} (partition, idurba, forme, libelle, txt, {code}, s{code},
                    nomfic, urlfic, insee, datappro, datvalid, geom, attributs,
                    source, date_source) from stdin""") as cp:
                for _, o in gdf.iterrows():
                    g = o.geometry
                    if g is None or g.is_empty or shapely.get_dimensions(g) != DIMENSION[forme]:
                        rapport["ecartes"].append((cls, o.get("gid"), None if g is None else g.geom_type))
                        continue
                    cp.write_row((partition, idurba, forme,
                                  vide_en_null(o.get("libelle")) or "(sans libellé)",
                                  vide_en_null(o.get("txt")),
                                  vide_en_null(o.get(code)) or "??",
                                  vide_en_null(o.get("s" + code)),
                                  vide_en_null(o.get("nomfic")), vide_en_null(o.get("urlfic")),
                                  insee, date_cnig(o.get("datappro")) or datappro,
                                  date_cnig(o.get("datvalid")),
                                  ewkb(g), Jsonb(proprietes(o)), source, date_source))

    compte = conn.execute("""
        select (select count(*) from urba.zone_urba    where partition = %(p)s),
               (select count(*) from urba.prescription where partition = %(p)s),
               (select count(*) from urba.information  where partition = %(p)s)""",
        {"p": partition}).fetchone()
    attendu = (len(zones), sum(len(g) for c, g in autres.items() if CLASSES[c][0] == "urba.prescription"),
               sum(len(g) for c, g in autres.items() if CLASSES[c][0] == "urba.information"))
    rapport.update(est_rnu=est_rnu, document=idurba, datappro=datappro, publie_le=date_source,
                   zones=compte[0], prescriptions=compte[1], informations=compte[2],
                   recus=attendu, duree_s=round(time.perf_counter() - t0, 1))
    return rapport


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--commune", choices=COMMUNES, metavar="INSEE")
    g.add_argument("--tout", action="store_true")
    args = p.parse_args()

    with connexion() as conn:
        for insee in (COMMUNES if args.tout else [args.commune]):
            r = integrer(conn, insee)
            nom = COMMUNES[insee]["nom"]
            if r["document"] is None:
                print(f"{insee} {nom:22} {'RNU' if r['est_rnu'] else 'aucun document publié'}")
                continue
            print(f"{insee} {nom:22} {r['document']:20} zones {r['zones']:>4}  "
                  f"prescr. {r['prescriptions']:>4}  infos {r['informations']:>4}  "
                  f"(reçus {r['recus']})  {r['duree_s']} s")
            for e in r["ecartes"]:
                print(f"      écarté : {e}")

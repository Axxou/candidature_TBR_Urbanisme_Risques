"""Intégration des parcelles du cadastre Etalab dans cadastre.parcelle.

Usage :  python etl/cadastre.py --commune 26198
         python etl/cadastre.py --tout

Pour chaque commune : contour administratif (geo.api.gouv.fr -> cadastre.commune),
téléchargement du GeoJSON Etalab (millésime le plus
récent), reprojection en Lambert 93, puis remplacement des parcelles de la
commune en une seule transaction (en cas d'erreur, la base reste inchangée).
"""
import argparse
import gzip
import io
import json
import re
import time

import geopandas as gpd
import requests
import shapely

from commun import COMMUNES, SRID, connexion

URL = ("https://cadastre.data.gouv.fr/data/etalab-cadastre/latest/geojson/"
       "communes/{dep}/{insee}/cadastre-{insee}-parcelles.json.gz")


def telecharger(insee: str) -> tuple[gpd.GeoDataFrame, str]:
    """Renvoie les parcelles de la commune en EPSG:2154 et le millésime Etalab."""
    url = URL.format(dep=COMMUNES[insee]["dep"], insee=insee)
    r = requests.get(url, timeout=120)
    r.raise_for_status()
    # « latest » redirige vers .../etalab-cadastre/<AAAA-MM-JJ>/... : c'est le millésime
    m = re.search(r"/etalab-cadastre/(\d{4}-\d{2}-\d{2})/", r.url)
    millesime = m.group(1) if m else "inconnu"

    gdf = gpd.read_file(io.BytesIO(gzip.decompress(r.content)))
    if gdf.crs is None:
        gdf = gdf.set_crs(4326)
    gdf = gdf.to_crs(SRID)
    # Le modèle impose des MultiPolygon
    gdf["geometry"] = [g if g.geom_type == "MultiPolygon" else shapely.MultiPolygon([g])
                       for g in gdf.geometry]
    return gdf, millesime


def charger(conn, insee: str, gdf: gpd.GeoDataFrame, millesime: str) -> int:
    """Remplace les parcelles de la commune ; renvoie le nombre de lignes chargées."""
    source = f"Cadastre Etalab, millésime {millesime}"
    geoms = shapely.to_wkb(shapely.set_srid(gdf.geometry.values, SRID), hex=True, include_srid=True)
    with conn.transaction():
        conn.execute("delete from cadastre.parcelle where insee = %s", (insee,))
        with conn.cursor().copy(
            "copy cadastre.parcelle (idu, insee, prefixe, section, numero, contenance,"
            " geom, source, date_source) from stdin"
        ) as copy:
            for row, geom in zip(gdf.itertuples(index=False), geoms):
                # contenance absente sur certaines parcelles : pandas passe alors
                # la colonne en float (NaN) ; on renvoie un entier ou NULL
                contenance = None if row.contenance != row.contenance else int(row.contenance)
                copy.write_row((row.id, row.commune, row.prefixe, row.section, row.numero,
                                contenance, geom, source, row.updated))
    return len(gdf)


def bilan(conn, insee: str) -> dict:
    """Quelques indicateurs de contrôle après chargement."""
    return dict(zip(
        ("parcelles", "invalides", "surface_ha", "hors_commune"),
        conn.execute("""
            select count(*),
                   count(*) filter (where not st_isvalid(geom)),
                   round(sum(st_area(geom))::numeric / 10000),
                   count(*) filter (where substr(idu, 1, 5) <> insee)
            from cadastre.parcelle where insee = %s""", (insee,)).fetchone()))


def charger_contour(conn, insee: str) -> None:
    """Contour administratif de la commune (geo.api.gouv.fr) -> cadastre.commune."""
    r = requests.get(f"https://geo.api.gouv.fr/communes/{insee}",
                     params={"fields": "nom,codeDepartement,contour", "format": "json"}, timeout=60)
    r.raise_for_status()
    c = r.json()
    conn.execute("""
        insert into cadastre.commune (insee, nom, departement, geom, date_source)
        values (%s, %s, %s,
                st_multi(st_transform(st_setsrid(st_geomfromgeojson(%s), 4326), %s)), current_date)
        on conflict (insee) do update set nom = excluded.nom, geom = excluded.geom,
            date_source = excluded.date_source, date_integration = now()""",
        (insee, c["nom"], c["codeDepartement"], json.dumps(c["contour"]), SRID))


def integrer(conn, insee: str) -> dict:
    t0 = time.perf_counter()
    charger_contour(conn, insee)
    gdf, millesime = telecharger(insee)
    charger(conn, insee, gdf, millesime)
    resultat = bilan(conn, insee) | {"millesime": millesime,
                                      "duree_s": round(time.perf_counter() - t0, 1)}
    return resultat


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--commune", choices=COMMUNES, metavar="INSEE")
    g.add_argument("--tout", action="store_true")
    args = p.parse_args()

    with connexion() as conn:
        for insee in (COMMUNES if args.tout else [args.commune]):
            r = integrer(conn, insee)
            print(f"{insee} {COMMUNES[insee]['nom']:22} {r['parcelles']:>6} parcelles"
                  f"  {r['surface_ha']:>5} ha  invalides: {r['invalides']}"
                  f"  millésime {r['millesime']}  ({r['duree_s']} s)")

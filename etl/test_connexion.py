"""Phase 0 : vérifie la connexion à Supabase et la présence de PostGIS.

Usage :  python etl/test_connexion.py
"""
import os
import sys

import psycopg
from dotenv import load_dotenv

load_dotenv()
sys.stdout.reconfigure(encoding="utf-8")  # console Windows (cp1252) : accents et symboles

url = os.getenv("DATABASE_URL")
if not url:
    sys.exit("DATABASE_URL absent : copie .env.example en .env et renseigne-le.")

try:
    with psycopg.connect(url, connect_timeout=10) as conn:
        version_pg = conn.execute("select version()").fetchone()[0]
        print("OK  connexion :", version_pg.split(",")[0])

        ext = conn.execute(
            "select extversion from pg_extension where extname = 'postgis'"
        ).fetchone()
        if ext is None:
            sys.exit("KO  PostGIS non activé : exécute `create extension postgis;` "
                     "dans le SQL Editor de Supabase.")
        print("OK  PostGIS", ext[0])

        # Test fonctionnel : reprojection WGS84 -> Lambert 93 (centre de Montélimar)
        x, y = conn.execute(
            "select st_x(g), st_y(g) from (select st_transform("
            "st_setsrid(st_makepoint(4.7509, 44.5581), 4326), 2154) g) t"
        ).fetchone()
        print(f"OK  EPSG:2154 disponible (Montélimar ≈ X {x:.0f} / Y {y:.0f})")
except psycopg.OperationalError as e:
    sys.exit(f"KO  connexion impossible : {e}")

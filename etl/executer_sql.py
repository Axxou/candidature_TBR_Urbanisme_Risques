"""Exécute un ou plusieurs fichiers SQL sur la base Supabase (DATABASE_URL).

Usage :  python etl/executer_sql.py sql/01_veille.sql [sql/02_tables.sql ...]
Chaque fichier est exécuté dans sa propre transaction : en cas d'erreur, rien
n'est appliqué pour ce fichier.
"""
import os
import sys
from pathlib import Path

import psycopg
from dotenv import load_dotenv

load_dotenv()
sys.stdout.reconfigure(encoding="utf-8")

if len(sys.argv) < 2:
    sys.exit(__doc__)

url = os.getenv("DATABASE_URL")
if not url:
    sys.exit("DATABASE_URL absent du .env")

with psycopg.connect(url) as conn:
    for chemin in map(Path, sys.argv[1:]):
        try:
            with conn.transaction():
                conn.execute(chemin.read_text(encoding="utf-8"))
            print(f"OK  {chemin}")
        except psycopg.Error as e:
            sys.exit(f"KO  {chemin} : {e}")

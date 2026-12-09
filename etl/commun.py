"""Configuration partagée par les scripts ETL et de veille.

    from commun import COMMUNES, connexion
"""
import os
import sys
from pathlib import Path

import psycopg
import truststore
from dotenv import load_dotenv

# Python utilise le magasin de certificats du système (Windows, macOS, Linux)
# plutôt que certifi : évite les erreurs CERTIFICATE_VERIFY_FAILED.
truststore.inject_into_ssl()

RACINE = Path(__file__).resolve().parent.parent
load_dotenv(RACINE / ".env")
sys.stdout.reconfigure(encoding="utf-8")

# Périmètre du POC (codes vérifiés sur geo.api.gouv.fr)
COMMUNES = {
    "26198": {"nom": "Montélimar",           "dep": "26"},
    "26008": {"nom": "Ancône",               "dep": "26"},
    "26085": {"nom": "Châteauneuf-du-Rhône", "dep": "26"},
    "26339": {"nom": "Savasse",              "dep": "26"},
    "07319": {"nom": "Le Teil",              "dep": "07"},
    "07191": {"nom": "Rochemaure",           "dep": "07"},
}

SRID = 2154  # Lambert 93


def connexion() -> psycopg.Connection:
    """Connexion à Supabase à partir de DATABASE_URL (.env ou secret GitHub).

    autocommit : chaque `with conn.transaction():` est une vraie transaction,
    validée à sa sortie. Sans cela, une requête isolée ouvre une transaction
    implicite, les blocs suivants deviennent des points de sauvegarde, et une
    erreur plus loin annule tout le travail déjà « réussi ».
    """
    url = os.getenv("DATABASE_URL")
    if not url:
        sys.exit("DATABASE_URL absent : renseigne-le dans .env")
    return psycopg.connect(url, connect_timeout=15, autocommit=True)

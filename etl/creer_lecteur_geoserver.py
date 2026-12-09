"""Active le rôle geoserver_lecteur et lui attribue un mot de passe aléatoire.

Usage :  python etl/creer_lecteur_geoserver.py

À lancer après sql/04_diffusion.sql (et à relancer pour changer le mot de
passe). Le mot de passe est affiché une seule fois, avec les paramètres de
connexion à reporter dans geoserver/.env sur le VPS ; il n'est stocké nulle
part ailleurs. Le script vérifie ensuite, en se connectant avec ce rôle, qu'il
lit les vues de diffusion et rien d'autre.
"""
import os
import re
import secrets
import string
import time
from urllib.parse import quote

import psycopg
from psycopg import sql

from commun import connexion

url = os.environ["DATABASE_URL"]
m = re.match(r"postgresql://postgres\.([a-z0-9]+):[^@]*@([^:/]+):(\d+)/(\w+)", url)
if not m:
    raise SystemExit("DATABASE_URL inattendu : pooler Supabase (postgres.<ref>@...) attendu")
ref, hote, port, base = m.groups()

alphabet = string.ascii_letters + string.digits  # sans caractère spécial : aucun encodage nécessaire
mdp = "".join(secrets.choice(alphabet) for _ in range(32))

with connexion() as conn:
    conn.execute(sql.SQL("alter role geoserver_lecteur with login password {}").format(sql.Literal(mdp)))

utilisateur = f"geoserver_lecteur.{ref}"  # format attendu par le pooler Supabase
print("Paramètres pour geoserver/.env (à ne pas commiter) :\n")
print(f"PG_HOST={hote}\nPG_PORT={port}\nPG_DATABASE={base}\nPG_USER={utilisateur}\nPG_PASSWORD={mdp}\n")

# Vérification avec le rôle lui-même (le pooler peut mettre quelques secondes à le connaître)
url_lecteur = f"postgresql://{quote(utilisateur)}:{mdp}@{hote}:{port}/{base}?sslmode=require"
for essai in range(6):
    try:
        lecteur = psycopg.connect(url_lecteur, connect_timeout=15, autocommit=True)
        break
    except psycopg.OperationalError as e:
        if essai == 5:
            raise SystemExit(f"Connexion du lecteur impossible : {e}")
        time.sleep(5)

with lecteur:
    for vue in ("parcelle", "commune", "zone_urba", "sup_assiette", "zone_ppr"):
        n = lecteur.execute(f"select count(*) from diffusion.{vue}").fetchone()[0]
        print(f"OK   lecture diffusion.{vue:13} {n:>6} lignes")
    for interdit in ("cadastre.parcelle", "veille.journal", "controle.anomalie"):
        try:
            lecteur.execute(f"select 1 from {interdit} limit 1")
            print(f"KO   {interdit} lisible : droits trop larges !")
        except psycopg.errors.InsufficientPrivilege:
            print(f"OK   {interdit} refusé")
    try:
        lecteur.execute("create table diffusion.essai (id int)")
        print("KO   écriture possible !")
    except psycopg.Error:
        print("OK   écriture refusée")

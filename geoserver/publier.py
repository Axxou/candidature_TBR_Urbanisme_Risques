"""Configure GeoServer par son API REST : espace de travail, entrepôt PostGIS,
couches, styles et service WMS. Puis vérifie que chaque couche s'affiche.

Usage (sur le VPS, dans le dossier geoserver/) :  python3 publier.py

Lit .env (même fichier que docker compose). Bibliothèque standard uniquement :
aucune installation nécessaire sur le VPS. Idempotent : crée ce qui manque,
met à jour le reste.
"""
import base64
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

ICI = Path(__file__).resolve().parent
ESPACE = "poc"
ENTREPOT = "supabase"

COUCHES = {  # nom de la vue (schéma diffusion) -> (titre, résumé)
    "commune":      ("Communes du périmètre", "Contours administratifs (geo.api.gouv.fr)"),
    "parcelle":     ("Parcelles cadastrales", "Cadastre Etalab, millésime le plus récent"),
    "zone_urba":    ("Zonage des PLU", "Zones U, AU, A, N des PLU publiés sur le Géoportail de l'Urbanisme"),
    "sup_assiette": ("Servitudes d'utilité publique", "Assiettes des SUP publiées sur le Géoportail de l'Urbanisme"),
    "zone_ppr":     ("Zonages réglementaires des PPR", "DDT de la Drôme et de l'Ardèche ; procédures Géorisques"),
}
# Emprise du périmètre en EPSG:3857 (calculée depuis cadastre.commune), pour le test d'affichage
EMPRISE_TEST = "514870,5538388,535933,5565003"


def lire_env() -> dict:
    env = {}
    for ligne in (ICI / ".env").read_text(encoding="utf-8").splitlines():
        ligne = ligne.strip()
        if ligne and not ligne.startswith("#") and "=" in ligne:
            k, v = ligne.split("=", 1)
            env[k.strip()] = v.strip()
    manquants = [k for k in ("DOMAINE", "GEOSERVER_ADMIN_PASSWORD", "PG_HOST", "PG_USER", "PG_PASSWORD")
                 if not env.get(k)]
    if manquants:
        sys.exit(f".env incomplet : {manquants}")
    return env


ENV = lire_env()
BASE = ENV.get("GEOSERVER_URL", "http://localhost:8080/geoserver").rstrip("/")
AUTH = "Basic " + base64.b64encode(f"admin:{ENV['GEOSERVER_ADMIN_PASSWORD']}".encode()).decode()


def rest(methode: str, chemin: str, corps=None, type_contenu="application/json", accepter_404=False):
    """Appel à l'API REST ; renvoie (statut, texte)."""
    donnees = None
    if corps is not None:
        donnees = corps.encode("utf-8") if isinstance(corps, str) else json.dumps(corps).encode("utf-8")
    req = urllib.request.Request(f"{BASE}/rest/{chemin}", data=donnees, method=methode,
                                 headers={"Authorization": AUTH, "Content-Type": type_contenu,
                                          "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        texte = e.read().decode("utf-8", "replace")
        if e.code == 404 and accepter_404:
            return 404, texte
        sys.exit(f"ÉCHEC {methode} {chemin} : HTTP {e.code} {texte[:500]}")


def existe(chemin: str) -> bool:
    return rest("GET", chemin, accepter_404=True)[0] == 200


def etape(message: str):
    print(f"  ok   {message}")


# ----------------------------------------------------------------------------- 1. connexion
statut, texte = rest("GET", "about/version.json")
version = next((r.get("Version") for r in json.loads(texte)["about"]["resource"] if r.get("@name") == "GeoServer"), "?")
etape(f"API REST joignable, GeoServer {version}, mot de passe administrateur accepté")

# ----------------------------------------------------------------------------- 2. espace de travail
if not existe(f"workspaces/{ESPACE}"):
    rest("POST", "workspaces", {"workspace": {"name": ESPACE}})
etape(f"espace de travail « {ESPACE} »")

# ----------------------------------------------------------------------------- 3. entrepôt PostGIS
parametres = {
    "dbtype": "postgis", "host": ENV["PG_HOST"], "port": ENV.get("PG_PORT", "5432"),
    "database": ENV.get("PG_DATABASE", "postgres"), "schema": "diffusion",
    "user": ENV["PG_USER"], "passwd": ENV["PG_PASSWORD"],
    "SSL mode": "REQUIRE",
    "Expose primary keys": "true",
    "Loose bbox": "true",
    "Estimated extends": "false",
    "preparedStatements": "false",
    # Pooler Supabase (mode session) : peu de connexions, renouvelées régulièrement
    "min connections": "1", "max connections": "5",
    "validate connections": "true",
    "Connection timeout": "20",
    "Max connection idle time": "300",
    "Evictor run periodicity": "300",
}
corps = {"dataStore": {"name": ENTREPOT, "description": "Supabase PostGIS (vues diffusion, lecture seule)",
                       "connectionParameters": {"entry": [{"@key": k, "$": v} for k, v in parametres.items()]}}}
if existe(f"workspaces/{ESPACE}/datastores/{ENTREPOT}"):
    rest("PUT", f"workspaces/{ESPACE}/datastores/{ENTREPOT}", corps)
else:
    rest("POST", f"workspaces/{ESPACE}/datastores", corps)
etape(f"entrepôt « {ENTREPOT} » ({ENV['PG_USER']}@{ENV['PG_HOST']}, schéma diffusion)")

# ----------------------------------------------------------------------------- 4. styles
for nom in COUCHES:
    sld = (ICI / "styles" / f"{nom}.sld").read_text(encoding="utf-8")
    if not existe(f"workspaces/{ESPACE}/styles/{nom}"):
        rest("POST", f"workspaces/{ESPACE}/styles?name={nom}", sld, "application/vnd.ogc.sld+xml")
    else:
        rest("PUT", f"workspaces/{ESPACE}/styles/{nom}", sld, "application/vnd.ogc.sld+xml")
etape(f"{len(COUCHES)} styles SLD chargés")

# ----------------------------------------------------------------------------- 5. couches
for nom, (titre, resume) in COUCHES.items():
    ft = {"featureType": {"name": nom, "nativeName": nom, "title": titre, "abstract": resume,
                          "srs": "EPSG:2154", "projectionPolicy": "FORCE_DECLARED", "enabled": True}}
    chemin = f"workspaces/{ESPACE}/datastores/{ENTREPOT}/featuretypes"
    if existe(f"{chemin}/{nom}"):
        rest("PUT", f"{chemin}/{nom}?recalculate=nativebbox,latlonbbox", ft)
    else:
        rest("POST", chemin, ft)
    rest("PUT", f"layers/{ESPACE}:{nom}",
         {"layer": {"defaultStyle": {"name": nom, "workspace": ESPACE}, "queryable": True}})
    etape(f"couche {ESPACE}:{nom} ({titre})")

# ----------------------------------------------------------------------------- 6. service WMS
rest("PUT", "services/wms/settings", {"wms": {
    "enabled": True,
    "title": "POC Urbanisme & Risques - Montélimar / Le Teil",
    "abstract": "Démonstration, sans valeur réglementaire. Zonages PLU, SUP et PPR de six communes.",
    "srs": {"string": ["EPSG:2154", "EPSG:3857", "EPSG:4326"]},
    "bboxForEachCRS": True}})
etape("service WMS : titre, projections limitées à 2154 / 3857 / 4326")

# ----------------------------------------------------------------------------- 7. vérification
print("\nVérification : rendu de chaque couche (GetMap, PNG 256 x 256, EPSG:3857)")
erreurs = 0
for nom in COUCHES:
    url = (f"{BASE}/{ESPACE}/wms?service=WMS&version=1.1.1&request=GetMap&layers={ESPACE}:{nom}"
           f"&styles=&srs=EPSG:3857&bbox={EMPRISE_TEST}&width=256&height=256&format=image/png")
    with urllib.request.urlopen(url, timeout=120) as r:
        type_ = r.headers.get("Content-Type", "")
        contenu = r.read()
    ok = type_.startswith("image/png") and len(contenu) > 500
    erreurs += not ok
    print(f"  {'ok ' if ok else 'KO '}  {nom:13} {type_:12} {len(contenu):>7} octets"
          + ("" if ok else f"  {contenu[:300].decode('utf-8', 'replace')}"))

print(f"\nURL publique du WMS : https://{ENV['DOMAINE']}/geoserver/{ESPACE}/wms?service=WMS&request=GetCapabilities")
sys.exit(1 if erreurs else 0)

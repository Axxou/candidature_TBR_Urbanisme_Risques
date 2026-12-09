# GeoServer : déploiement sur le VPS

Architecture : **Caddy** (HTTPS Let's Encrypt, ports 80/443) relaie **uniquement le WMS** vers **GeoServer**, qui lit les vues du schéma `diffusion` de Supabase avec un rôle en lecture seule (`geoserver_lecteur`). L'interface d'administration et l'API REST de GeoServer n'écoutent que sur `127.0.0.1:8080` : on y accède par un tunnel SSH.

```
navigateur ──HTTPS──► Caddy :443 ──(/geoserver/poc/wms seulement)──► GeoServer :8080 ──SSL──► Supabase (diffusion.*)
                                                                        ▲
administrateur ──tunnel SSH──► 127.0.0.1:8080 (interface web, API REST)┘
```

| Fichier | Rôle |
|---|---|
| `docker-compose.yml` | GeoServer 2.28.6 (image officielle OSGeo) et Caddy 2.11 |
| `Caddyfile` | HTTPS automatique ; tout ce qui n'est pas WMS renvoie 404 |
| `.env.example` | Domaine, mot de passe administrateur, connexion PostGIS (copier en `.env`) |
| `styles/*.sld` | Zonage (U rouge, AU orange, A jaune, N vert), parcelles, SUP (hachures par groupe), PPR (rouge / bleu), communes |
| `publier.py` | Configure GeoServer par l'API REST et vérifie le rendu de chaque couche |

## 1. Prérequis

- Un VPS (4 Go de RAM minimum ; ici OVH VPS-2, 8 Go) sous **Ubuntu 24.04**, avec son adresse IP.
- Le dépôt GitHub doit être **public** pour l'étape 4 (sinon copier le dossier avec `scp -r geoserver ubuntu@<IP_DU_VPS>:~/`).
- Un sous-domaine dont l'enregistrement DNS **A** pointe vers cette IP : chez votre registrar (`geo.mondomaine.fr`), ou gratuitement sur [duckdns.org](https://www.duckdns.org) (`monpoc.duckdns.org`). Vérifier avec `nslookup <sous-domaine>` avant de continuer : Caddy en a besoin pour obtenir le certificat.

## 2. Préparer le serveur

```bash
ssh ubuntu@<IP_DU_VPS>

sudo apt update && sudo apt upgrade -y
# Pare-feu : SSH, HTTP (validation Let's Encrypt) et HTTPS uniquement
sudo ufw allow OpenSSH && sudo ufw allow 80/tcp && sudo ufw allow 443/tcp && sudo ufw --force enable

# Docker
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit            # puis se reconnecter pour que le groupe docker soit pris en compte
```

## 3. Identifiants de la base (sur votre PC)

```bash
python etl/executer_sql.py sql/04_diffusion.sql     # si ce n'est pas déjà fait
python etl/creer_lecteur_geoserver.py
```

Le script affiche les lignes `PG_HOST` … `PG_PASSWORD` (le mot de passe n'est montré qu'une fois ; relancer le script en génère un nouveau) et vérifie que le rôle ne lit que les vues de diffusion.

## 4. Déployer

```bash
ssh ubuntu@<IP_DU_VPS>
git clone https://github.com/Axxou/candidature_TBR_Urbanisme_Risques.git
cd candidature_TBR_Urbanisme_Risques/geoserver

cp .env.example .env
openssl rand -hex 24          # mot de passe administrateur à copier dans .env
nano .env                     # DOMAINE, GEOSERVER_ADMIN_PASSWORD, lignes PG_* de l'étape 3

docker compose up -d
docker compose ps             # attendre « healthy » pour geoserver (1 à 2 minutes)
docker compose logs caddy     # « certificate obtained successfully » pour le domaine
```

## 5. Publier les couches

```bash
python3 publier.py
```

Le script crée l'espace de travail `poc`, l'entrepôt `supabase`, charge les 5 styles, publie les 5 couches, règle le service WMS, puis demande une image de chaque couche et signale tout rendu en erreur. Il peut être relancé sans risque (après une modification de style, par exemple).

## 6. Vérifier depuis votre PC

- WMS public : `https://<sous-domaine>/geoserver/poc/wms?service=WMS&request=GetCapabilities` → document XML listant les 5 couches.
- Une image : `https://<sous-domaine>/geoserver/poc/wms?service=WMS&version=1.1.1&request=GetMap&layers=poc:zone_urba,poc:commune&styles=&srs=EPSG:3857&bbox=514870,5538388,535933,5565003&width=768&height=970&format=image/png`
- Administration fermée : `https://<sous-domaine>/geoserver/web/` et `/geoserver/rest/` → **404**.

## Administration

```bash
ssh -L 8080:localhost:8080 ubuntu@<IP_DU_VPS>
# puis, dans le navigateur du PC : http://localhost:8080/geoserver/web  (admin / mot de passe du .env)
```

Mise à jour : `docker compose pull && docker compose up -d`. La configuration GeoServer est dans le volume `geoserver_data` ; en cas de perte, `python3 publier.py` la recrée entièrement.

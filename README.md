# POC Urbanisme & Risques – Montélimar / Le Teil

> **Démonstration, sans valeur réglementaire.** Les données affichées proviennent de sources ouvertes (Géoportail de l'Urbanisme, Géorisques, Etalab) et ne sont pas opposables.

**Viewer en ligne : https://axxou.github.io/candidature_TBR_Urbanisme_Risques/** · Flux WMS : `https://poc-tbr-geomaticien.duckdns.org/geoserver/poc/wms`

## Contexte

Ce dépôt est une preuve de concept réalisée dans le cadre d'une candidature. Il montre une chaîne complète de traitement de l'information d'urbanisme et des risques :

1. Intégration automatisée des données (cadastre, documents d'urbanisme, SUP, PPR) dans une base PostGIS au format des standards CNIG.
2. Une **fiche parcelle** qui croise la parcelle avec les zonages, prescriptions, SUP et PPR, en indiquant la source et la date de chaque information.
3. Une **veille automatique** quotidienne (GitHub Actions) qui détecte les évolutions des documents et déclenche leur réintégration.
4. Une diffusion **WMS** (GeoServer) et un **viewer web** (Leaflet).

## Périmètre

Six communes de part et d'autre du Rhône, autour de Montélimar :

| Commune | Département | Code INSEE |
|---|---|---|
| Montélimar | Drôme (26) | 26198 |
| Ancône | Drôme (26) | 26008 |
| Châteauneuf-du-Rhône | Drôme (26) | 26085 |
| Savasse | Drôme (26) | 26339 |
| Le Teil | Ardèche (07) | 07319 |
| Rochemaure | Ardèche (07) | 07191 |

Codes vérifiés sur l'API Découpage administratif (geo.api.gouv.fr).

## Architecture

```
 Sources ouvertes                      Traitement                   Diffusion
 ─────────────────                     ──────────                   ─────────
 API Carto GPU (DU, SUP) ─┐
 Géorisques (PPR)        ─┼─► etl/integrer.py ──► Supabase  ──► GeoServer (WMS, HTTPS) ─┐
 Cadastre Etalab         ─┘        ▲              PostgreSQL       │                      ├─► docs/ (Leaflet,  
                                   │              + PostGIS        └► API REST ───────────┘    GitHub Pages)
                     veille/veille.py (cron 6 h)  (EPSG:2154)         fiche_parcelle(idu)
                     GitHub Actions ──► veille.journal
```

| Dossier | Contenu |
|---|---|
| `sql/` | Schémas et tables (`cadastre`, `urba`, `sup`, `risques`, `veille`, `controle`), fonctions de l'API, vues de diffusion |
| `etl/` | Scripts d'intégration Python |
| `veille/` | Script de veille des sources |
| `geoserver/` | Déploiement GeoServer + Caddy (Docker), styles SLD, publication |
| `docs/` | Viewer Leaflet statique (publié par GitHub Pages) |
| `.github/workflows/` | Exécution planifiée de la veille |

## Installation

Prérequis : Python 3.12 ou plus récent, un projet Supabase (offre gratuite) avec PostGIS activé (`create extension postgis;` dans le SQL Editor).

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/macOS : source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env          # puis renseigner DATABASE_URL (pooler, mode session)
python etl/test_connexion.py
python etl/executer_sql.py sql/00_schemas.sql sql/01_veille.sql sql/02_tables.sql
python etl/integrer.py --tout   # environ 1 min : cadastre, PLU, SUP, PPR, contrôles
python etl/executer_sql.py sql/03_fiche_parcelle.sql sql/04_diffusion.sql sql/05_viewer.sql
```

### Intégration des données

| Commande | Effet |
|---|---|
| `python etl/integrer.py --commune 26198` | Réintègre une commune (option répétable), puis SUP, PPR et contrôles |
| `python etl/integrer.py --tout` | Réintègre les six communes |
| `python etl/integrer.py --depuis-veille` | Réintègre les communes signalées `a_integrer` par la veille, puis solde le journal |
| `python etl/controles.py` | Relance seulement les contrôles qualité |

Code de sortie non nul si une étape échoue ou s'il reste une anomalie bloquante.

| Donnée | Source | Table |
|---|---|---|
| Parcelles | Cadastre Etalab (millésime le plus récent) | `cadastre.parcelle` |
| Contours communaux | geo.api.gouv.fr | `cadastre.commune` |
| PLU : zonage, prescriptions, informations | API Carto GPU | `urba.*` |
| Servitudes d'utilité publique | API Carto GPU | `sup.acte`, `sup.assiette` |
| Procédures PPR | API Géorisques v1 | `risques.ppr` |
| Zonages réglementaires PPR | DDT 26 (WFS Géo-IDE), DDT 07 (ATOM open-datara) | `risques.zone_ppr` |
| Anomalies | Contrôles automatiques | `controle.anomalie` |

## Avancement

- [x] Phase 0 : environnement
- [x] Phase 1 : modèle de données
- [x] Phase 2 : intégration des données
- [x] Phase 3 : fiche parcelle
- [x] Phase 4 : veille automatique
- [x] Phase 5 : GeoServer
- [x] Phase 6 : viewer Leaflet
- [ ] Phase 7 : finalisation

### Fiche parcelle (API REST)

```bash
curl -X POST "https://<ref-projet>.supabase.co/rest/v1/rpc/fiche_parcelle"      -H "apikey: <clé anon>" -H "Content-Type: application/json"      -d '{"p_idu": "07319000BM0190"}'
```

Renvoie un JSON : parcelle, document d'urbanisme, zones, prescriptions, informations, servitudes (avec leurs actes), zones de PPR touchées et PPR de la commune. **Chaque élément porte sa source, la date de la donnée chez le producteur et sa date d'intégration.** Une intersection inférieure à 2 % de la parcelle est signalée `marginale` (décalage probable entre cadastre et plan). `parcelle_au_point(p_lon, p_lat)` renvoie la parcelle sous un point.

Sécurité : les tables restent fermées à l'API (RLS sans politique) ; les deux fonctions sont `SECURITY DEFINER`, en lecture seule, avec un `search_path` fixé, et seules exécutables par les rôles `anon` et `authenticated`. Test : `python etl/tester_api.py`.

### Veille automatique

Chaque matin (GitHub Actions, `.github/workflows/veille.yml`), `veille/veille.py` interroge 6 sources pour les 6 communes et compare une empreinte des champs suivis à l'état enregistré (`veille.etat`) :

| Source | Ce qui est suivi |
|---|---|
| GPU, commune | statut RNU |
| GPU, document | identifiant, version et date de publication du PLU |
| GPU, SUP | date de publication et nombre d'assiettes de chaque servitude |
| Géorisques | liste des PPR, date de modification, révision en cours |
| data.gouv.fr (DDT 26 et 07) | date de mise à jour des jeux de zonages PPR |
| Cadastre Etalab | millésime, date et taille du fichier |

Chaque changement est inscrit dans `veille.journal` avec `a_integrer = true` ; l'étape suivante du workflow lance `etl/integrer.py --depuis-veille`, qui réintègre les communes concernées puis solde le journal. Le rapport s'affiche dans l'onglet *Summary* de l'exécution. **Garde-fou** : si une source renvoie soudain une liste vide (panne possible), le changement est journalisé sans déclencher de réintégration.

```bash
python veille/veille.py --verifier   # ce que renvoie chaque source, champs suivis présents ?
python veille/veille.py --dry-run    # comparaison sans écriture
python veille/veille.py              # passage réel
```

### Diffusion WMS (GeoServer)

GeoServer, derrière Caddy (HTTPS), publie 5 couches en WMS : communes, parcelles, zonage des PLU, servitudes, zonages des PPR. Il lit les vues du schéma `diffusion` (`sql/04_diffusion.sql`) avec un rôle dédié qui ne peut lire que ces vues ; seul le WMS est exposé sur Internet. Déploiement pas à pas : [geoserver/README.md](geoserver/README.md).

- **Flux WMS public** (à ajouter dans QGIS : *Couche → Ajouter une couche WMS*) : `https://poc-tbr-geomaticien.duckdns.org/geoserver/poc/wms`
- Hébergement : VPS OVH (Ubuntu 24.04), GeoServer 2.28.6 et Caddy en conteneurs Docker, certificat Let's Encrypt.
- Vérifié depuis l'extérieur : rendu des 5 couches (GetMap), interrogation (GetFeatureInfo en JSON), en-tête CORS pour le viewer ; interface d'administration, API REST et WFS renvoient 404.

### Viewer (Leaflet, GitHub Pages)

Site statique sans compilation (`docs/` : HTML, CSS, JavaScript, Leaflet 1.9.4 chargé avec contrôle d'intégrité) :

- fonds Plan IGN et photographies aériennes (Géoplateforme), masque autour des 6 communes ;
- couches WMS de GeoServer, avec opacité et légende (`GetLegendGraphic`) ;
- **clic sur une parcelle** → `parcelle_au_point` puis `fiche_parcelle` : zonage, prescriptions, servitudes et actes, zones de PPR et PPR de la commune, chacun avec sa source et ses dates ; lien partageable (`#parcelle=07319000BM0190`) ;
- **journal de veille** (`journal_veille`) : dernier passage, changements des 90 derniers jours, filtre par commune, badge « à intégrer » ;
- recherche d'adresse (Base adresse nationale, service de géocodage de la Géoplateforme) ;
- mention « Démonstration, sans valeur réglementaire » permanente ; panneau en bas d'écran sur mobile.

`docs/config.js` contient l'URL de l'API, l'URL du WMS et la clé **publishable** de Supabase, faite pour être publiée : elle ne permet que d'exécuter les quatre fonctions ouvertes au rôle `anon` (`sql/03_fiche_parcelle.sql`, `sql/05_viewer.sql`). Publication : *Settings › Pages › Deploy from a branch*, branche `main`, dossier `/docs`.

## Limites connues

- **Données non opposables** : seuls les documents officiels font foi.
- **Qualité des sources** : 22 géométries invalides (cadastre, GPU, DDT) réparées automatiquement ; 20 recouvrements entre zones de PLU, dont deux zones N superposées sur 1 ha à Montélimar (tracés dans `controle.anomalie`).
- **SUP** : couverture limitée à ce que les gestionnaires publient sur le GPU ; le site patrimonial remarquable de Montélimar n'y figure que par son périmètre global ; les assiettes de PPR (PM1) ne donnent que l'enveloppe du plan.
- **PPR** : le zonage du PSS du Rhône (1979) n'est pas publié pour le périmètre ; Montélimar n'est couverte que par un PER de 1994, un nouveau PPRi étant prescrit (2026) ; dates divergentes entre Géorisques et le GPU pour le PPRi de Châteauneuf-du-Rhône.

## Usage de l'IA

_Section complétée au fil du projet : ce que l'IA a produit, ce qui a été corrigé, comment cela a été vérifié._

| Phase | Produit par l'IA | Corrigé / vérifié par moi |
|---|---|---|
| 0 | Arborescence, README, script de test de connexion | |
| 1 | Schémas SQL (CNIG), RLS, contrôles de cohérence | Contrainte de géométrie réécrite : PostGIS en déduisait un faux type dans `geometry_columns` (repéré à la vérification) |
| 2 | Intégration du cadastre Etalab (`etl/cadastre.py`) | Deux bugs trouvés en recomptant les lignes en base : contenance vide convertie en décimal ; transactions imbriquées qui annulaient des communes déjà « chargées » (passage en autocommit) |
| 2 | Intégration des documents d'urbanisme GPU (`etl/urba.py`) | Comportement réel de l'API vérifié avant d'écrire le code (`_limit`/`_start` ignorés : contrôle reçu = annoncé) ; comptages base = API ; couverture du zonage contrôlée contre le cadastre |
| 2 | Intégration des SUP (`etl/sup.py`) | Trois erreurs du premier jet repérées par recoupement : identifiant d'assiette supposé unique (faux entre partitions 26/07 : T1 perdue au Teil) ; jointure acte par `idsup` (0 % pour AC1 et A4, remplacée par `fichier` : 100 %) ; rattachement communal trop large (débords le long du Rhône, seuil relatif) |
| 2 | Intégration des PPR (`etl/risques.py`) | Sources recherchées et testées une à une avant le code (Géorisques, WFS BRGM et Géoplateforme sans zonage, data.gouv, Géo-IDE, open-datara) ; paramètre Géorisques corrigé (`code_insee` ignoré → `codeInsee`) ; liens « ZIP » open-datara inutilisables, remplacés par le flux ATOM trouvé via le catalogue ; absence du PSS sud expliquée (zones publiées à 38 km du périmètre) |
| 2 | Contrôles qualité et commande unique (`etl/controles.py`, `etl/integrer.py`) | Requête de réparation simplifiée après échec ; défaut de conception corrigé (relancer les contrôles effaçait la trace des géométries réparées) ; boucle veille → réintégration testée par simulation |
| 3 | Fonction `fiche_parcelle` et tests (`sql/03_fiche_parcelle.sql`, `etl/tester_api.py`) | Testée avec le rôle `anon` sur 4 parcelles (U, A, zone rouge du Teil, SPR) ; lecture directe des tables refusée vérifiée ; noms techniques des SUP remplacés par des libellés de catégorie ; seuil « marginal » ajouté après observation des décalages cadastre / plans ; erreur supposée 404 renvoyée en 500 par l'API, corrigée (code `PGRST`) grâce au test REST |
| 4 | Veille (`veille/veille.py`, workflow GitHub Actions) | Sources et champs ajustés d'après les réponses réelles (`--verifier`) ; second passage à vide pour vérifier l'absence de faux changements ; détection testée par altération temporaire de l'état ; garde-fou « réponse vide » ajouté puis testé par une panne simulée (mon premier scénario de test ne le sollicitait pas) |
| 5 | Configuration GeoServer / Caddy, styles SLD, script de publication REST, rôle de lecture | Version de l'image vérifiée sur le registre OSGeo plutôt que supposée ; droits du rôle `geoserver_lecteur` testés en se connectant avec lui (5 vues lisibles, tables sources et écriture refusées) ; emprise de test calculée depuis la base ; déploiement vérifié depuis l'extérieur (HTTPS, 404 sur l'administration, rendu et GetFeatureInfo) ; échec du certificat diagnostiqué dans les journaux de Caddy (faute de frappe dans le domaine) |
| 6 | Viewer Leaflet (`docs/`), fonctions `perimetre` et `journal_veille` (`sql/05_viewer.sql`) | Services vérifiés avant usage (géocodage Géoplateforme, tuiles IGN, CORS de GeoServer) ; empreintes d'intégrité de Leaflet recalculées sur les fichiers ; type de clé contrôlé (publishable, jamais la clé secrète) ; rendu vérifié par captures bureau et mobile (390 px) ; noms de communes répétés dans chaque tuile WMS repérés à la capture, couche des limites passée en image unique |

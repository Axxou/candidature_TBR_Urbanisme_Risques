# POC Urbanisme & Risques – Montélimar / Le Teil

> **Démonstration, sans valeur réglementaire.** Les données affichées proviennent de sources ouvertes (Géoportail de l'urbanisme, Géorisques, Etalab, DDT) et ne sont pas opposables : seuls les documents officiels font foi.

| | |
|---|---|
| **Viewer** | **https://axxou.github.io/candidature_TBR_Urbanisme_Risques/** |
| **Flux WMS** (QGIS : *Couche › Ajouter une couche WMS*) | `https://poc-tbr-geomaticien.duckdns.org/geoserver/poc/wms` |
| **Exemple de fiche** | [Le Teil, parcelle en zone rouge du PPRi](https://axxou.github.io/candidature_TBR_Urbanisme_Risques/#parcelle=07319000BM0190) |
| **Parcours de démonstration** | [DEMO.md](DEMO.md) |

![Viewer : fiche d'une parcelle du Teil](captures/fiche_parcelle.png)

## Ce que montre ce POC

Preuve de concept réalisée pour une candidature : une chaîne complète, de la donnée ouverte à la réponse d'urbanisme, sur six communes de part et d'autre du Rhône.

1. **Intégration automatisée** du cadastre, des PLU, des servitudes d'utilité publique (SUP) et des plans de prévention des risques (PPR) dans PostGIS, au format des standards CNIG, avec contrôles qualité.
2. **Fiche parcelle** : la parcelle croisée avec le zonage, les prescriptions, les SUP et les PPR, **chaque information portant sa source, la date de la donnée et sa date d'intégration**.
3. **Veille quotidienne** (GitHub Actions) : détecte les changements chez les producteurs (nouveau PLU, SUP republiée, PPR révisé, nouveau millésime cadastral) et relance l'intégration des communes concernées.
4. **Diffusion** : WMS public (GeoServer, styles SLD) et viewer web (Leaflet) avec fiche, journal de veille et recherche d'adresse.

| Donnée | Volume intégré |
|---|---|
| Parcelles cadastrales | 43 015 |
| Documents d'urbanisme (PLU) | 6 : 437 zones, 1 168 prescriptions, 504 informations |
| Servitudes d'utilité publique | 154 assiettes (8 catégories), 73 actes |
| Plans de prévention des risques | 10 procédures, 1 246 zones réglementaires |
| Contrôles qualité | 0 anomalie bloquante, 45 avertissements tracés |

## Périmètre

| Commune | Département | Code INSEE |
|---|---|---|
| Montélimar | Drôme (26) | 26198 |
| Ancône | Drôme (26) | 26008 |
| Châteauneuf-du-Rhône | Drôme (26) | 26085 |
| Savasse | Drôme (26) | 26339 |
| Le Teil | Ardèche (07) | 07319 |
| Rochemaure | Ardèche (07) | 07191 |

Codes vérifiés sur l'API Découpage administratif (geo.api.gouv.fr). Deux départements, donc deux DDT et deux façons de publier les zonages PPR : c'est voulu.

## Architecture

```
 Sources ouvertes                 Traitement                          Diffusion
 ────────────────                 ──────────                          ─────────
 API Carto GPU (PLU, SUP) ─┐
 Géorisques (PPR)          ├─► etl/integrer.py ─► Supabase ──────► GeoServer + Caddy (VPS) ─ WMS HTTPS ─┐
 DDT 26 / 07 (zonages PPR) │   + contrôles        PostgreSQL 17       vues diffusion.*, rôle lecture seule │
 Cadastre Etalab           ┘        ▲             PostGIS (2154)                                           ├─► Viewer Leaflet
                                    │                  │                                                   │   (GitHub Pages)
              veille/veille.py ─────┘                  └─► API REST : fiche_parcelle, parcelle_au_point, ──┘
              GitHub Actions, chaque matin                 perimetre, journal_veille (clé publishable)
```

| Dossier | Contenu |
|---|---|
| `sql/` | Schémas et tables (`cadastre`, `urba`, `sup`, `risques`, `veille`, `controle`), fonctions de l'API, vues de diffusion |
| `etl/` | Scripts d'intégration et de contrôle (Python) |
| `veille/` | Script de veille des sources |
| `.github/workflows/` | Veille planifiée et réintégration ; compilation et publication du viewer |
| `geoserver/` | Déploiement GeoServer + Caddy (Docker), styles SLD, publication par l'API REST |
| `viewer/` | Viewer Leaflet en TypeScript (Vite), publié sur GitHub Pages |
| `captures/` | Captures d'écran du viewer |

### Choix techniques

| Choix | Raison |
|---|---|
| **Supabase** (PostgreSQL + PostGIS hébergé) | Base spatiale gratuite, accessible depuis GitHub Actions, avec une API REST générée : la fiche parcelle est une fonction SQL, sans serveur applicatif à maintenir. |
| **Python + GeoPandas/pyogrio** | GDAL embarqué (pas d'installation système), lecture directe des GeoJSON, Shapefile et flux WFS. |
| **Modèle CNIG** | Noms et codes des standards PLU, SUP et PPR : les données restent comparables à celles des autres territoires. |
| **Veille par empreinte** | On compare un condensé (SHA-256) des seuls champs significatifs de chaque source : pas de faux changements, et chaque écart est expliqué champ par champ. |
| **GeoServer derrière Caddy** | WMS standard lisible par tout SIG ; Caddy gère le HTTPS automatiquement et ne laisse passer que le WMS (administration par tunnel SSH). |
| **Viewer TypeScript + Vite** | Types stricts calqués sur les réponses de l'API (une colonne renommée en SQL casse la compilation, pas l'écran de l'utilisateur) ; logique et affichage séparés ; site statique hébergé gratuitement, qui n'appelle que des fonctions en lecture. |

**Coût de fonctionnement** : environ 7 € HT par mois (VPS OVH) ; Supabase, GitHub Actions, GitHub Pages et DuckDNS en offre gratuite.

## Installation

Prérequis : Python 3.12 ou plus récent, un projet Supabase (offre gratuite) avec PostGIS activé (`create extension postgis;` dans le SQL Editor).

```bash
python -m venv .venv
.venv\Scripts\activate          # Windows  (Linux/macOS : source .venv/bin/activate)
pip install -r requirements.txt
copy .env.example .env          # puis renseigner DATABASE_URL (pooler, mode session) et SUPABASE_ANON_KEY
python etl/test_connexion.py
python etl/executer_sql.py sql/00_schemas.sql sql/01_veille.sql sql/02_tables.sql
python etl/integrer.py --tout   # environ 1 min : cadastre, PLU, SUP, PPR, contrôles
python etl/executer_sql.py sql/03_fiche_parcelle.sql sql/04_diffusion.sql sql/05_viewer.sql
python etl/tester_api.py        # fiche parcelle et sécurité de l'API
```

GeoServer : [geoserver/README.md](geoserver/README.md). Veille : ajouter le secret `DATABASE_URL` dans *Settings › Secrets and variables › Actions*. Viewer : *Settings › Pages › Source* = « GitHub Actions » (voir [Viewer](#viewer-leaflet-typescript-github-pages)).

## Intégration des données

| Commande | Effet |
|---|---|
| `python etl/integrer.py --commune 26198` | Réintègre une commune (option répétable), puis SUP, PPR et contrôles |
| `python etl/integrer.py --tout` | Réintègre les six communes |
| `python etl/integrer.py --depuis-veille` | Réintègre les communes signalées `a_integrer` par la veille, puis solde le journal |
| `python etl/controles.py` | Relance seulement les contrôles qualité |

Code de sortie non nul si une étape échoue ou s'il reste une anomalie bloquante. Chaque commune est remplacée dans une transaction : en cas d'erreur, la version précédente reste en place.

| Donnée | Source | Table |
|---|---|---|
| Parcelles | Cadastre Etalab (millésime le plus récent) | `cadastre.parcelle` |
| Contours communaux | geo.api.gouv.fr | `cadastre.commune` |
| PLU : zonage, prescriptions, informations | API Carto GPU | `urba.*` |
| Servitudes d'utilité publique | API Carto GPU | `sup.acte`, `sup.assiette` |
| Procédures PPR | API Géorisques v1 | `risques.ppr` |
| Zonages réglementaires PPR | DDT 26 (WFS Géo-IDE), DDT 07 (ATOM open-datara) | `risques.zone_ppr` |
| Anomalies | Contrôles automatiques | `controle.anomalie` |

**Contrôles qualité** (`etl/controles.py`) : géométries invalides réparées et tracées, types de zone inconnus, codes et libellés manquants, documents sans date, recouvrements entre zones de PLU (bloquant si les types diffèrent sur plus de 100 m²), zones hors commune, PPR approuvés sans date ou sans zonage, communes sans données.

## Fiche parcelle (API REST)

```bash
curl -X POST "https://<ref-projet>.supabase.co/rest/v1/rpc/fiche_parcelle" \
     -H "apikey: <clé publishable>" -H "Content-Type: application/json" \
     -d '{"p_idu": "07319000BM0190"}'
```

Renvoie un JSON : parcelle, document d'urbanisme, zones, prescriptions, informations, servitudes (avec leurs actes), zones de PPR touchées et PPR de la commune. **Chaque élément porte sa source, la date de la donnée chez le producteur et sa date d'intégration.** Une intersection inférieure à 2 % de la parcelle est signalée `marginale` (décalage probable entre cadastre et plan). Une parcelle inconnue renvoie une erreur 404.

| Fonction | Rôle |
|---|---|
| `fiche_parcelle(p_idu)` | Fiche complète d'une parcelle |
| `parcelle_au_point(p_lon, p_lat)` | Parcelle sous un point (clic sur la carte) |
| `perimetre()` | Contours des communes et masque du viewer |
| `journal_veille(p_insee)` | Journal de veille (90 jours) et derniers passages |

**Sécurité** : les tables restent fermées à l'API (RLS activée, aucune politique). Les fonctions sont `SECURITY DEFINER`, en lecture seule, avec un `search_path` fixé ; les rôles `anon` et `authenticated` n'ont que le droit de les exécuter. `python etl/tester_api.py` vérifie les fiches de 4 parcelles types et le refus d'accès direct aux tables.

## Veille automatique

Chaque matin (`.github/workflows/veille.yml`), `veille/veille.py` interroge 6 sources pour les 6 communes et compare une empreinte des champs suivis à l'état enregistré (`veille.etat`) :

| Source | Ce qui est suivi |
|---|---|
| GPU, commune | statut RNU |
| GPU, document | identifiant, version et date de publication du PLU |
| GPU, SUP | date de publication et nombre d'assiettes de chaque servitude |
| Géorisques | liste des PPR, date de modification, révision en cours |
| data.gouv.fr (DDT 26 et 07) | date de mise à jour des jeux de zonages PPR |
| Cadastre Etalab | millésime, date et taille du fichier |

Chaque changement est inscrit dans `veille.journal` avec `a_integrer = true` ; l'étape suivante du workflow lance `etl/integrer.py --depuis-veille`, qui réintègre les communes concernées puis solde le journal. Le rapport s'affiche dans l'onglet *Summary* de l'exécution et dans l'onglet *Veille* du viewer. **Garde-fou** : si une source renvoie soudain une liste vide (panne possible), le changement est journalisé « à vérifier » sans déclencher de réintégration.

```bash
python veille/veille.py --verifier   # ce que renvoie chaque source, champs suivis présents ?
python veille/veille.py --dry-run    # comparaison sans écriture
python veille/veille.py              # passage réel
```

## Diffusion WMS (GeoServer)

GeoServer, derrière Caddy (HTTPS), publie 5 couches en WMS : communes, parcelles, zonage des PLU, servitudes, zonages des PPR. Il lit les vues du schéma `diffusion` (`sql/04_diffusion.sql`) avec un rôle dédié qui ne peut lire que ces vues ; seul le WMS est exposé sur Internet. Déploiement pas à pas : [geoserver/README.md](geoserver/README.md).

- Hébergement : VPS OVH (Ubuntu 24.04), GeoServer 2.28.6 et Caddy en conteneurs Docker, certificat Let's Encrypt.
- Styles SLD : zonage par famille (U rouge, AU orange, A jaune, N vert), SUP hachurées par groupe, PPR rouge / bleu, étiquettes selon l'échelle.
- Vérifié depuis l'extérieur : rendu des 5 couches (GetMap), interrogation (GetFeatureInfo en JSON), en-tête CORS pour le viewer ; interface d'administration, API REST et WFS renvoient 404.

## Viewer (Leaflet, TypeScript, GitHub Pages)

| Bureau | Mobile |
|---|---|
| ![Onglet veille](captures/veille.png) | ![Viewer sur mobile](captures/mobile.png) |

Site statique en TypeScript strict, compilé par Vite (Leaflet 1.9.4 inclus dans le paquet, sans CDN) :

- fonds Plan IGN et photographies aériennes (Géoplateforme), masque autour des 6 communes ;
- couches WMS de GeoServer, avec opacité et légende (`GetLegendGraphic`) ;
- **clic sur une parcelle** → `parcelle_au_point` puis `fiche_parcelle`, avec sources et dates ; lien partageable (`#parcelle=…`) ;
- **journal de veille** : dernier passage, changements des 90 derniers jours, filtre par commune, badge « à intégrer » ;
- recherche d'adresse (Base adresse nationale, géocodage de la Géoplateforme) ;
- mention « Démonstration, sans valeur réglementaire » permanente ; panneau en bas d'écran sur mobile.

`viewer/src/config.ts` contient l'URL de l'API, l'URL du WMS et la clé **publishable** de Supabase, faite pour être publiée : elle ne permet que d'exécuter les quatre fonctions ci-dessus.

Le code sépare la logique (données, carte) de l'affichage (gabarits HTML et événements) :

```
viewer/src/
├── main.ts              point d'entrée : assemble carte, services et vues
├── config.ts            URL et clé publique
├── types/               types des réponses de l'API et du géocodage
├── services/            appels réseau : API Supabase, géocodage BAN
├── carte/               Leaflet : panes, fonds IGN, couches WMS, masque, sélection
├── ui/                  vues du panneau (événements, DOM) et gabarits *-rendu.ts (fonctions pures)
│   ├── fiche/  veille/  couches/  recherche/
│   └── panneau.ts       onglets et repli mobile
├── utils/               format des dates et nombres, échappement HTML, liens directs
└── styles/style.css
```

```bash
cd viewer
npm install
npm run dev       # serveur de développement (http://localhost:5173)
npm run check     # vérification des types
npm run build     # types + compilation dans viewer/dist
```

À chaque push sur `main` qui touche `viewer/`, le workflow `.github/workflows/viewer.yml` vérifie les types, compile et publie sur GitHub Pages ; sur une pull request, il vérifie et compile sans publier.

## Limites connues

- **Données non opposables** : seuls les documents officiels font foi ; le viewer le rappelle en permanence.
- **Qualité des sources** : 22 géométries invalides (cadastre, GPU, DDT) réparées automatiquement ; 20 recouvrements entre zones de PLU, dont deux zones N superposées sur 1 ha à Montélimar (tracés dans `controle.anomalie`). Les décalages entre cadastre et plans produisent de petites intersections, signalées « marginales ».
- **SUP** : couverture limitée à ce que les gestionnaires publient sur le GPU ; le site patrimonial remarquable de Montélimar n'y figure que par son périmètre global ; les assiettes de PPR (PM1) ne donnent que l'enveloppe du plan.
- **PPR** : le zonage du PSS du Rhône (1979) n'est pas publié pour le périmètre ; Montélimar n'est couverte que par un PER de 1994, un nouveau PPRi étant prescrit (2026) ; dates divergentes entre Géorisques et le GPU pour le PPRi de Châteauneuf-du-Rhône.
- **Veille** : elle détecte qu'une source a changé, pas le contenu réglementaire du changement ; les déclenchements planifiés de GitHub Actions peuvent être retardés.
- **Exploitation** : un seul VPS, sans redondance ni sauvegarde automatisée de la configuration GeoServer (recréée par `publier.py`) ; nom de domaine gratuit (DuckDNS) ; le projet Supabase gratuit est mis en pause après 7 jours sans activité, ce que la veille quotidienne évite.

## Usage de l'IA

Ce projet a été réalisé avec un assistant de programmation IA (Claude Code). J'ai défini le plan et le périmètre, validé chaque étape avant la suivante, créé et déployé l'infrastructure (Supabase, VPS, DNS, GitHub). L'IA a rédigé l'essentiel du code ; le tableau indique, pour chaque phase, les erreurs repérées et la façon dont le résultat a été vérifié.

| Phase | Produit | Erreurs repérées, vérifications |
|---|---|---|
| 0 | Arborescence, README, script de test de connexion | Connexion vérifiée (PostGIS, reprojection 2154) ; certificats SSL Windows et encodage de la console corrigés |
| 1 | Schémas SQL (CNIG), RLS, contrôles de cohérence | Contrainte de géométrie réécrite : PostGIS en déduisait un faux type dans `geometry_columns` (repéré à la vérification) |
| 2 | Intégration du cadastre Etalab (`etl/cadastre.py`) | Deux bugs trouvés en recomptant les lignes en base : contenance vide convertie en décimal ; transactions imbriquées qui annulaient des communes déjà « chargées » (passage en autocommit) |
| 2 | Intégration des documents d'urbanisme GPU (`etl/urba.py`) | Comportement réel de l'API vérifié avant d'écrire le code (`_limit`/`_start` ignorés : contrôle reçu = annoncé) ; comptages base = API ; couverture du zonage contrôlée contre le cadastre |
| 2 | Intégration des SUP (`etl/sup.py`) | Trois erreurs du premier jet repérées par recoupement : identifiant d'assiette supposé unique (faux entre partitions 26/07 : T1 perdue au Teil) ; jointure acte par `idsup` (0 % pour AC1 et A4, remplacée par `fichier` : 100 %) ; rattachement communal trop large (débords le long du Rhône, seuil relatif) |
| 2 | Intégration des PPR (`etl/risques.py`) | Sources recherchées et testées une à une avant le code (Géorisques, WFS BRGM et Géoplateforme sans zonage, data.gouv, Géo-IDE, open-datara) ; paramètre Géorisques corrigé (`code_insee` ignoré → `codeInsee`) ; liens « ZIP » open-datara inutilisables, remplacés par le flux ATOM trouvé via le catalogue ; absence du PSS sud expliquée (zones publiées à 38 km du périmètre) |
| 2 | Contrôles qualité et commande unique (`etl/controles.py`, `etl/integrer.py`) | Requête de réparation simplifiée après échec ; défaut de conception corrigé (relancer les contrôles effaçait la trace des géométries réparées) ; boucle veille → réintégration testée par simulation |
| 3 | Fonction `fiche_parcelle` et tests (`sql/03_fiche_parcelle.sql`, `etl/tester_api.py`) | Testée avec le rôle `anon` sur 4 parcelles (U, A, zone rouge du Teil, SPR) ; lecture directe des tables refusée vérifiée ; noms techniques des SUP remplacés par des libellés de catégorie ; seuil « marginal » ajouté après observation des décalages cadastre / plans ; erreur supposée 404 renvoyée en 500 par l'API, corrigée (code `PGRST`) grâce au test REST |
| 4 | Veille (`veille/veille.py`, workflow GitHub Actions) | Sources et champs ajustés d'après les réponses réelles (`--verifier`) ; second passage à vide pour vérifier l'absence de faux changements ; détection testée par altération temporaire de l'état ; garde-fou « réponse vide » ajouté puis testé par une panne simulée (le premier scénario de test ne le sollicitait pas) |
| 5 | Configuration GeoServer / Caddy, styles SLD, script de publication REST, rôle de lecture | Version de l'image vérifiée sur le registre OSGeo plutôt que supposée ; droits du rôle `geoserver_lecteur` testés en se connectant avec lui (5 vues lisibles, tables sources et écriture refusées) ; déploiement vérifié depuis l'extérieur (HTTPS, 404 sur l'administration, rendu et GetFeatureInfo) ; échec du certificat diagnostiqué dans les journaux de Caddy (faute de frappe dans le domaine) |
| 6 | Viewer Leaflet, fonctions `perimetre` et `journal_veille` (`sql/05_viewer.sql`) | Services vérifiés avant usage (géocodage Géoplateforme, tuiles IGN, CORS de GeoServer) ; empreintes d'intégrité de Leaflet recalculées sur les fichiers ; type de clé contrôlé (publishable, jamais la clé secrète) ; rendu vérifié par captures bureau et mobile (390 px) ; noms de communes répétés dans chaque tuile WMS repérés à la capture, couche des limites passée en image unique |
| 7 | README final, parcours de démonstration | Chiffres du README relus contre la base ; liens et captures pris sur le site en ligne |
| 8 | Viewer réécrit en TypeScript (`viewer/`), logique et affichage séparés, publication par GitHub Actions | Compilation stricte sans erreur ; build de production vérifié par captures (fiche, couches, veille) et console sans erreur ; module JS refusé par le serveur Python local (type MIME `text/plain` sous Windows), test refait avec `vite preview` |

**Règles suivies** : aucun secret dans le dépôt (historique vérifié avant le passage en public) ; aucune source supposée sans avoir été interrogée ; chaque étape vérifiée sur les données réelles avant la suivante.

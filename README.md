# POC Urbanisme & Risques – Montélimar / Le Teil

> **Démonstration, sans valeur réglementaire.** Les données affichées proviennent de sources ouvertes (Géoportail de l'Urbanisme, Géorisques, Etalab) et ne sont pas opposables.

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
 Cadastre Etalab         ─┘        ▲              PostgreSQL       │                      ├─► viewer/ (Leaflet,
                                   │              + PostGIS        └► API REST ───────────┘    GitHub Pages)
                     veille/veille.py (cron 6 h)  (EPSG:2154)         fiche_parcelle(idu)
                     GitHub Actions ──► veille.journal
```

| Dossier | Contenu |
|---|---|
| `sql/` | Schémas et tables (`cadastre`, `urba`, `sup`, `risques`, `veille`, `controle`), fonction `fiche_parcelle` |
| `etl/` | Scripts d'intégration Python |
| `veille/` | Script de veille des sources |
| `viewer/` | Site Leaflet statique |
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
```

## Avancement

- [x] Phase 0 : environnement
- [x] Phase 1 : modèle de données
- [ ] Phase 2 : intégration des données
- [ ] Phase 3 : fiche parcelle
- [ ] Phase 4 : veille automatique
- [ ] Phase 5 : GeoServer
- [ ] Phase 6 : viewer Leaflet
- [ ] Phase 7 : finalisation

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

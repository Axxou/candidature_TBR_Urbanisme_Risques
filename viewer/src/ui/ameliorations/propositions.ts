// Pistes d'amélioration pour passer du POC (6 communes) à un grand territoire (département, région, France).
import type { NomIcone } from "./icones";

/** indispensable : bloque le passage à l'échelle ; recommande : coût ou fiabilité ; confort : valeur ajoutée */
export type Priorite = "indispensable" | "recommande" | "confort";

export interface Proposition {
  titre: string;
  /** La limite actuelle du POC */
  constat: string;
  proposition: string;
  priorite: Priorite;
  /** Outils ou services envisageables */
  outils?: string[];
}

export interface Theme {
  id: NomIcone;
  titre: string;
  description: string;
  propositions: Proposition[];
}

export const PRIORITES: Record<Priorite, { libelle: string; classe: string; description: string }> = {
  indispensable: { libelle: "Indispensable", classe: "danger", description: "Bloque le passage à un grand territoire" },
  recommande: { libelle: "Recommandé", classe: "attention", description: "Réduit les coûts ou fiabilise l'exploitation" },
  confort: { libelle: "Confort", classe: "ok", description: "Valeur ajoutée pour les utilisateurs" },
};

export const THEMES: Theme[] = [
  {
    id: "base",
    titre: "Base de données et hébergement",
    description: "Supabase gratuit convient à 6 communes, pas à un département.",
    propositions: [
      {
        titre: "Sortir de l'offre gratuite de Supabase",
        constat: "Base limitée à 500 Mo, mise en pause après 7 jours d'inactivité, sans sauvegarde à un instant donné "
          + "ni engagement de service. Le POC ne tient que parce que le territoire est petit.",
        proposition: "Passer sur un PostgreSQL/PostGIS dimensionné : offre payante Supabase, base managée d'un hébergeur, "
          + "ou serveur auto-hébergé. Comparer le coût mensuel à volumétrie réelle (stockage, trafic sortant, calcul).",
        priorite: "indispensable",
        outils: ["PostgreSQL managé (OVHcloud, Scaleway)", "Supabase Pro", "PostGIS auto-hébergé"],
      },
      {
        titre: "Partitionner les grosses tables par département",
        constat: "Toutes les parcelles et toutes les zones sont dans une seule table. À l'échelle d'une région ou de la France "
          + "(plusieurs dizaines de millions de parcelles), index et rechargements deviennent lourds.",
        proposition: "Partitionnement déclaratif PostgreSQL par département : chaque partition a ses propres index spatiaux, "
          + "un rechargement remplace une partition sans toucher aux autres, les requêtes n'en lisent qu'une.",
        priorite: "indispensable",
        outils: ["PARTITION BY LIST (departement)", "Index GiST par partition"],
      },
      {
        titre: "Sauvegardes et plan de reprise",
        constat: "Aucune sauvegarde automatisée ni restauration testée : une erreur d'intégration ou une perte du projet "
          + "obligerait à tout recharger depuis les sources.",
        proposition: "Sauvegardes complètes et journaux de transactions (restauration à une heure donnée), conservées hors de "
          + "l'hébergeur principal, avec un test de restauration régulier.",
        priorite: "indispensable",
        outils: ["pgBackRest", "WAL-G", "Stockage objet S3"],
      },
      {
        titre: "Charger dans une zone tampon puis basculer",
        constat: "Les rechargements suppriment puis réinsèrent dans les tables consultées. Sur un gros volume, "
          + "les transactions s'allongent et pèsent sur la consultation.",
        proposition: "Intégrer dans un schéma tampon, contrôler, puis basculer d'un coup (échange de partition ou de schéma). "
          + "En cas d'anomalie bloquante, la version précédente reste en ligne.",
        priorite: "recommande",
        outils: ["ALTER TABLE … ATTACH / DETACH PARTITION", "Schéma de staging"],
      },
      {
        titre: "Séparer la lecture de l'écriture",
        constat: "La même base sert l'ETL, GeoServer et l'API du viewer : une grosse intégration ralentit la carte.",
        proposition: "Ajouter un réplica en lecture pour GeoServer et l'API, et réserver le serveur principal aux écritures.",
        priorite: "confort",
        outils: ["Réplication en flux PostgreSQL", "PgBouncer"],
      },
      {
        titre: "Hébergement souverain",
        constat: "Supabase, GitHub et GitHub Pages sont des services étrangers. Une collectivité ou un service de l'État "
          + "peut exiger un hébergement en France ou qualifié.",
        proposition: "Choisir un hébergeur français ou européen (qualification SecNumCloud si nécessaire) "
          + "et documenter où se trouvent les données et les traitements.",
        priorite: "recommande",
        outils: ["OVHcloud", "Scaleway", "Outscale"],
      },
    ],
  },
  {
    id: "etl",
    titre: "Intégration des données",
    description: "Un ETL commune par commune ne passe pas à 36 000 communes.",
    propositions: [
      {
        titre: "Partir des fichiers nationaux plutôt que d'appels par commune",
        constat: "Cadastre téléchargé commune par commune, API Carto interrogée commune par commune et plafonnée à 5 000 objets "
          + "par réponse : à l'échelle nationale, cela fait des dizaines de milliers d'appels.",
        proposition: "Charger les millésimes départementaux ou nationaux (cadastre Etalab ou Parcellaire Express de l'IGN, "
          + "téléchargements et flux WFS du Géoportail de l'urbanisme) et réserver les API aux mises à jour ponctuelles.",
        priorite: "indispensable",
        outils: ["Cadastre Etalab (départemental)", "Parcellaire Express IGN", "WFS du GPU", "ogr2ogr"],
      },
      {
        titre: "Référentiel des communes à jour et non codé en dur",
        constat: "La liste des 6 communes et leurs sources sont écrites dans le code (etl/commun.py, etl/risques.py).",
        proposition: "Table de référence alimentée par le Code officiel géographique (COG) de l'INSEE, avec ses millésimes : "
          + "fusions et scissions de communes, rattachement aux EPCI et départements, périmètre activable par territoire.",
        priorite: "indispensable",
        outils: ["COG INSEE", "API Découpage administratif"],
      },
      {
        titre: "Connecteurs de zonage PPR configurables",
        constat: "Les zonages PPR viennent de deux DDT, chacune avec son format et son URL écrits dans le code.",
        proposition: "Décrire chaque source (URL, format, correspondance des champs) dans une table, avec un connecteur générique "
          + "par standard (COVADIS, GPU). Ajouter un département devient une ligne de configuration, pas du code.",
        priorite: "indispensable",
        outils: ["Standard COVADIS PPR", "Table de sources", "Mappings YAML"],
      },
      {
        titre: "Paralléliser et reprendre sur erreur",
        constat: "Les communes sont traitées les unes après les autres ; une erreur en cours de route oblige à relancer.",
        proposition: "Découper le travail par commune ou département dans une file de tâches traitée par plusieurs workers, "
          + "avec reprise de ce qui a échoué et limitation de débit pour respecter les quotas des API.",
        priorite: "indispensable",
        outils: ["File de tâches (Celery, RQ)", "Orchestrateur (voir Automatisation)"],
      },
      {
        titre: "Chargement incrémental",
        constat: "Chaque réintégration remplace toutes les données d'une commune, et les SUP sur tout le périmètre.",
        proposition: "Ne charger que les objets nouveaux, modifiés ou supprimés, grâce aux empreintes déjà calculées par la veille. "
          + "Moins de volume transféré, de calcul et de verrous.",
        priorite: "recommande",
        outils: ["Empreintes sha256 (déjà en veille)", "MERGE PostgreSQL"],
      },
      {
        titre: "Contrôles qualité limités aux données rechargées",
        constat: "Tous les contrôles portent sur tout le périmètre à chaque passage ; celui des recouvrements compare "
          + "les zones deux à deux.",
        proposition: "Limiter les contrôles aux partitions et communes rechargées, et lancer les contrôles coûteux "
          + "(recouvrements, hors périmètre) en tâche de fond.",
        priorite: "recommande",
      },
      {
        titre: "Précalculer les croisements parcelle × réglementation",
        constat: "La fiche parcelle croise les couches à la demande : c'est rapide pour une parcelle, mais inutilisable "
          + "pour des statistiques ou des exports sur tout un territoire.",
        proposition: "Table des intersections recalculée à chaque intégration, qui servirait aussi la page Statistiques "
          + "et les exports en masse.",
        priorite: "confort",
        outils: ["Vue matérialisée", "Table d'intersections indexée"],
      },
    ],
  },
  {
    id: "automatisation",
    titre: "Automatisation et services tiers",
    description: "La chaîne repose sur GitHub Actions et sur des API externes.",
    propositions: [
      {
        titre: "Remplacer GitHub Actions par un orchestrateur",
        constat: "La veille et l'intégration tournent sur une tâche planifiée GitHub : le déclenchement peut être retardé, "
          + "le temps d'exécution est plafonné et tout dépend d'un compte GitHub.",
        proposition: "Orchestrateur hébergé avec le reste de l'infrastructure : enchaînement des étapes, historique, relances, "
          + "exécutions par département, visibilité sur chaque tâche.",
        priorite: "indispensable",
        outils: ["Airflow", "Prefect", "Dagster", "Kestra"],
      },
      {
        titre: "Se protéger des pannes et changements des API tierces",
        constat: "API Carto, Géorisques, data.gouv.fr et les serveurs des DDT peuvent être indisponibles, changer de format "
          + "ou limiter le débit. Le POC s'arrête alors proprement, mais reste dépendant.",
        proposition: "Conserver une copie brute de chaque réponse (rejouable sans rappeler la source), vérifier la structure "
          + "reçue avant intégration, relancer avec un délai croissant, et garder en ligne la dernière version valide.",
        priorite: "indispensable",
        outils: ["Stockage objet S3", "Validation de schéma (pydantic, JSON Schema)", "tenacity"],
      },
      {
        titre: "Supervision et alertes",
        constat: "Le rapport d'exécution n'est lisible que dans GitHub ; personne n'est prévenu d'un échec "
          + "ni d'une panne de GeoServer.",
        proposition: "Alertes (courriel, messagerie d'équipe) sur échec d'intégration ou anomalie bloquante, sondes de "
          + "disponibilité du WMS et de l'API, tableau de bord des durées et volumes.",
        priorite: "indispensable",
        outils: ["Prometheus", "Grafana", "Uptime Kuma", "Sentry"],
      },
      {
        titre: "Infrastructure décrite en code",
        constat: "Le VPS, la base et les réglages GeoServer ont été mis en place à la main ou par des scripts séparés.",
        proposition: "Décrire serveurs, réseau, base et déploiements en code versionné, pour recréer ou dupliquer "
          + "l'environnement (test, production) en une commande.",
        priorite: "recommande",
        outils: ["Terraform / OpenTofu", "Ansible", "Docker Compose ou Kubernetes"],
      },
      {
        titre: "Secrets et droits minimaux",
        constat: "L'ETL se connecte avec le rôle propriétaire de la base, dont l'accès est stocké dans un secret GitHub.",
        proposition: "Rôle ETL dédié limité aux schémas qu'il alimente, secrets dans un coffre, renouvelés régulièrement.",
        priorite: "recommande",
        outils: ["HashiCorp Vault", "Rôles PostgreSQL dédiés"],
      },
      {
        titre: "Prévoir un repli pour les services IGN",
        constat: "Fonds de plan et géocodage viennent de la Géoplateforme de l'IGN, appelée directement par le navigateur.",
        proposition: "Service public fiable, mais à surveiller : relever les quotas d'usage, prévoir un fond de repli "
          + "et un message clair si le géocodage ne répond pas.",
        priorite: "confort",
        outils: ["Géoplateforme IGN", "Fond OpenStreetMap de repli"],
      },
    ],
  },
  {
    id: "diffusion",
    titre: "Diffusion cartographique",
    description: "Un GeoServer unique sur un petit VPS ne tient pas la charge d'un grand territoire.",
    propositions: [
      {
        titre: "Mettre les tuiles en cache",
        constat: "Chaque déplacement sur la carte fait recalculer les images par GeoServer, sur un seul VPS de 8 Go.",
        proposition: "Cache de tuiles (WMTS) précalculé aux petites échelles, rempli à la demande aux grandes, "
          + "et vidé seulement sur les emprises modifiées après une intégration. CDN devant le cache.",
        priorite: "indispensable",
        outils: ["GeoWebCache", "MapProxy", "CDN"],
      },
      {
        titre: "Redondance du serveur cartographique",
        constat: "Un seul VPS, sans redondance : s'il tombe, la carte n'a plus de couches.",
        proposition: "Plusieurs instances de GeoServer derrière un répartiteur de charge, configuration partagée et "
          + "recréée automatiquement (le script publier.py le permet déjà).",
        priorite: "recommande",
        outils: ["Répartiteur de charge", "GeoServer en cluster", "publier.py"],
      },
      {
        titre: "Passer aux tuiles vectorielles",
        constat: "Les couches arrivent en images (WMS) : impossible de changer le style ou d'interroger un objet "
          + "sans repasser par le serveur.",
        proposition: "Servir des tuiles vectorielles depuis PostGIS ou des fichiers statiques : rendu dans le navigateur, "
          + "charge serveur bien plus faible, styles et filtres dynamiques.",
        priorite: "recommande",
        outils: ["Martin", "pg_tileserv", "PMTiles", "MapLibre GL"],
      },
      {
        titre: "Généraliser selon l'échelle",
        constat: "Les géométries sont servies à pleine résolution quel que soit le niveau de zoom.",
        proposition: "Vues simplifiées pour les petites échelles (départements, régions), parcelles affichées seulement "
          + "aux grandes échelles.",
        priorite: "recommande",
        outils: ["ST_SimplifyPreserveTopology", "Seuils d'échelle SLD"],
      },
      {
        titre: "Nom de domaine institutionnel",
        constat: "Le WMS est publié sur un sous-domaine gratuit DuckDNS.",
        proposition: "Domaine de la structure, avec certificat et supervision de l'expiration.",
        priorite: "recommande",
      },
      {
        titre: "Services ouverts et catalogue",
        constat: "Seul le WMS est ouvert ; les données ne sont pas décrites dans un catalogue.",
        proposition: "Publier aussi en WFS ou OGC API Features pour les SIG des partenaires, avec des métadonnées "
          + "conformes INSPIRE moissonnées par data.gouv.fr et le Géocatalogue.",
        priorite: "confort",
        outils: ["OGC API Features", "GeoNetwork", "INSPIRE"],
      },
    ],
  },
  {
    id: "application",
    titre: "API et application",
    description: "Ce qui doit changer côté viewer et API quand le volume et le nombre d'utilisateurs augmentent.",
    propositions: [
      {
        titre: "Protéger l'API publique",
        constat: "La clé publique de Supabase permet d'appeler les fonctions sans limite de débit : un usage abusif "
          + "consomme le quota du projet.",
        proposition: "Limitation de débit, cache HTTP des réponses (fiche parcelle, périmètre) et passerelle d'API ; "
          + "ou API dédiée si l'on quitte Supabase.",
        priorite: "recommande",
        outils: ["Passerelle d'API", "Cache HTTP", "FastAPI"],
      },
      {
        titre: "Ne charger que ce qui est à l'écran",
        constat: "Le viewer charge au démarrage les contours de toutes les communes et la liste complète pour la veille.",
        proposition: "Charger les contours et le journal par emprise ou par territoire choisi, et sélectionner "
          + "commune, EPCI ou département par une recherche plutôt qu'une liste déroulante.",
        priorite: "indispensable",
      },
      {
        titre: "Tests automatisés",
        constat: "La CI vérifie les types et la compilation, mais pas les résultats de la fiche parcelle "
          + "ni l'ETL sur des données de référence.",
        proposition: "Tests de l'ETL sur des extraits figés, tests SQL de fiche_parcelle sur des parcelles témoins, "
          + "tests de bout en bout du viewer.",
        priorite: "recommande",
        outils: ["pytest", "pgTAP", "Playwright"],
      },
      {
        titre: "Comptes et profils",
        constat: "Tout est public et en lecture seule.",
        proposition: "Profils (grand public, instructeur ADS, administrateur), fonctions réservées "
          + "(exports, anomalies détaillées), journal des consultations.",
        priorite: "confort",
        outils: ["Supabase Auth", "Keycloak", "ProConnect"],
      },
      {
        titre: "Accessibilité et performance",
        constat: "L'application suit de bonnes pratiques, sans audit formel.",
        proposition: "Audit RGAA, budget de performance mobile, mesures réelles des temps de réponse.",
        priorite: "confort",
        outils: ["RGAA", "Lighthouse"],
      },
    ],
  },
  {
    id: "donnees",
    titre: "Données et gouvernance",
    description: "Faire vivre les données au-delà de la démonstration.",
    propositions: [
      {
        titre: "Historiser les versions",
        constat: "Seule la dernière version de chaque document est conservée ; on ne peut pas savoir ce qui s'appliquait "
          + "à une date donnée.",
        proposition: "Tables versionnées (dates de début et de fin de validité) pour consulter une fiche « à la date du… » "
          + "et comparer deux versions d'un PLU.",
        priorite: "recommande",
        outils: ["Tables temporelles", "temporal_tables"],
      },
      {
        titre: "Renvoyer les anomalies aux producteurs",
        constat: "Les défauts relevés (recouvrements, typezones hors nomenclature…) restent dans la base du POC.",
        proposition: "Exporter régulièrement les anomalies par producteur (commune, DDT, gestionnaire de SUP) "
          + "pour qu'elles soient corrigées à la source.",
        priorite: "confort",
        outils: ["Export CSV / GeoPackage", "Signalement au GPU"],
      },
      {
        titre: "Compléter les thèmes",
        constat: "Le POC couvre zonage PLU, SUP et PPR.",
        proposition: "Ajouter les cartes communales et PLUi, OAP, retrait-gonflement des argiles, sismicité, "
          + "radon, atlas des zones inondables, bruit, ICPE (API Géorisques).",
        priorite: "confort",
        outils: ["API Géorisques", "GPU"],
      },
      {
        titre: "Documentation d'exploitation",
        constat: "La documentation décrit l'installation du POC, pas le fonctionnement courant d'un service.",
        proposition: "Procédures d'exploitation (ajout d'un territoire, reprise après incident, mise à jour des sources), "
          + "responsabilités et engagements de service.",
        priorite: "recommande",
      },
    ],
  },
];

/** Taille du territoire visé, en nombre de communes (ordres de grandeur) */
export const ECHELLES = [
  { libelle: "POC", exemple: "Montélimar / Le Teil", communes: 6 },
  { libelle: "Un département", exemple: "ex. la Drôme", communes: 360 },
  { libelle: "Une région", exemple: "ex. Auvergne-Rhône-Alpes", communes: 4000 },
  { libelle: "La France", exemple: "communes au 1er janvier", communes: 35000 },
];

/** Maillons de la chaîne, de la source à l'utilisateur ; theme renvoie aux propositions associées */
export const SCHEMA: { icone: NomIcone; titre: string; aujourdhui: string; cible: string; theme?: NomIcone }[] = [
  { icone: "sources", titre: "Sources", aujourdhui: "API appelées commune par commune",
    cible: "Fichiers nationaux, copie locale des réponses" },
  { icone: "automatisation", titre: "Automatisation", aujourdhui: "Tâche planifiée GitHub Actions",
    cible: "Orchestrateur supervisé, alertes", theme: "automatisation" },
  { icone: "etl", titre: "Intégration", aujourdhui: "Séquentielle, rechargement complet",
    cible: "Par département, en parallèle, incrémentale", theme: "etl" },
  { icone: "base", titre: "Base", aujourdhui: "Supabase gratuit, une seule table par couche",
    cible: "PostGIS partitionné, sauvegardé, répliqué", theme: "base" },
  { icone: "diffusion", titre: "Diffusion", aujourdhui: "Un GeoServer sur un VPS, sans cache",
    cible: "Cache de tuiles, CDN, tuiles vectorielles", theme: "diffusion" },
  { icone: "application", titre: "Application", aujourdhui: "Tout le périmètre chargé au démarrage",
    cible: "Chargement par emprise, API protégée", theme: "application" },
];

/** Feuille de route : une étape par priorité */
export const ETAPES: Record<Priorite, string> = {
  indispensable: "Fondations",
  recommande: "Fiabiliser",
  confort: "Enrichir",
};

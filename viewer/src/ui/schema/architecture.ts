// Architecture du POC (aujourd'hui) et architecture visée pour un grand territoire (cible).
// Les positions sont les positions de départ, en pixels du plan ; l'utilisateur peut ensuite déplacer les éléments.
import type { NomIcone } from "../ameliorations/icones";

export interface Couloir {
  id: string;
  titre: string;
  icone: NomIcone;
}

export interface Noeud {
  id: string;
  couloir: string;
  titre: string;
  sousTitre: string;
  description: string;
  /** Limite pour le passage à l'échelle (vue « aujourd'hui ») */
  limite?: string;
  /** Élément absent du POC (vue « cible ») */
  nouveau?: boolean;
  /** Image affichée sur la carte : nom d'un fichier JPG, PNG ou SVG du dossier viewer/public/logos/ */
  logo?: string;
  x: number;
  y: number;
}

export interface Lien {
  de: string;
  vers: string;
  libelle?: string;
  /** Lien secondaire : tracé en pointillés */
  secondaire?: boolean;
}

export interface Architecture {
  noeuds: Noeud[];
  liens: Lien[];
}

/** Largeur d'un couloir et position de départ des colonnes */
export const LARGEUR_COULOIR = 250;
const col = (i: number) => i * LARGEUR_COULOIR + 22;

export const COULOIRS: Couloir[] = [
  { id: "sources", titre: "Sources", icone: "sources" },
  { id: "automatisation", titre: "Automatisation", icone: "automatisation" },
  { id: "traitement", titre: "Traitement", icone: "etl" },
  { id: "stockage", titre: "Stockage", icone: "base" },
  { id: "diffusion", titre: "Diffusion", icone: "diffusion" },
  { id: "usages", titre: "Usages", icone: "application" },
];

export const AUJOURDHUI: Architecture = {
  noeuds: [
    { id: "cadastre", logo: "etalab.png", couloir: "sources", titre: "Cadastre Etalab", sousTitre: "Fichiers par commune",
      description: "Parcelles téléchargées commune par commune (GeoJSON), millésime lu dans l'URL.",
      limite: "Un téléchargement par commune : 35 000 à l'échelle nationale.", x: col(0), y: 70 },
    { id: "gpu", logo: "ign.png", couloir: "sources", titre: "API Carto GPU", sousTitre: "PLU et SUP",
      description: "Zonage, prescriptions, informations des PLU et assiettes des servitudes.",
      limite: "Appels par commune, réponses plafonnées à 5 000 objets.", x: col(0), y: 190 },
    { id: "georisques", logo: "brgm.png", couloir: "sources", titre: "Géorisques", sousTitre: "Procédures PPR",
      description: "Liste, état et dates des plans de prévention des risques (API GASPAR).", x: col(0), y: 310 },
    { id: "ddt", couloir: "sources", titre: "DDT 26 et 07", sousTitre: "Zonages PPR",
      description: "Zonages réglementaires des PPR publiés par les DDT de la Drôme et de l'Ardèche.",
      limite: "Deux sources aux formats différents, écrites dans le code.", x: col(0), y: 430 },
    { id: "ign", logo: "ign.png", couloir: "sources", titre: "Géoplateforme IGN", sousTitre: "Fonds et géocodage",
      description: "Fonds de plan (WMTS) et recherche d'adresse, appelés directement par le navigateur.", x: col(0), y: 560 },

    { id: "actions", logo: "github-actions.png", couloir: "automatisation", titre: "GitHub Actions", sousTitre: "Tâche planifiée, 6 h",
      description: "Lance chaque matin la veille puis la réintégration des communes signalées ; rapport dans GitHub.",
      limite: "Déclenchement parfois retardé, durée plafonnée, aucune alerte en cas d'échec.", x: col(1), y: 250 },

    { id: "veille", logo: "python.png", couloir: "traitement", titre: "Veille", sousTitre: "veille.py",
      description: "Compare l'empreinte des objets de chaque source à l'état enregistré et journalise les changements.", x: col(2), y: 120 },
    { id: "etl", logo: "python.png", couloir: "traitement", titre: "ETL Python", sousTitre: "cadastre, urba, sup, risques",
      description: "Télécharge, normalise et charge les données ; remplace celles de la commune en une transaction.",
      limite: "Communes traitées une à une, rechargement complet.", x: col(2), y: 300 },
    { id: "controles", logo: "python.png", couloir: "traitement", titre: "Contrôles qualité", sousTitre: "controles.py",
      description: "Répare les géométries, détecte recouvrements, valeurs inconnues et champs manquants.",
      limite: "Portent sur tout le périmètre à chaque passage.", x: col(2), y: 480 },

    { id: "supabase", logo: "supabase.png", couloir: "stockage", titre: "Supabase", sousTitre: "PostgreSQL + PostGIS",
      description: "Schémas cadastre, urba, sup, risques, veille et controle ; vues de diffusion ; fonctions SQL.",
      limite: "Offre gratuite : 500 Mo, mise en pause après 7 jours d'inactivité, pas de sauvegarde.", x: col(3), y: 300 },

    { id: "geoserver", logo: "geoserver.png", couloir: "diffusion", titre: "GeoServer + Caddy", sousTitre: "VPS OVH, WMS",
      description: "Publie les vues du schéma diffusion en WMS, derrière Caddy (HTTPS).",
      limite: "Un seul serveur, sans cache de tuiles ni redondance.", x: col(4), y: 190 },
    { id: "api", logo: "supabase.png", couloir: "diffusion", titre: "API REST Supabase", sousTitre: "fiche_parcelle, perimetre…",
      description: "Fonctions SQL en lecture seule exposées au viewer avec une clé publique.",
      limite: "Pas de limitation de débit ni de cache.", x: col(4), y: 410 },

    { id: "viewer", logo: "leaflet.png", couloir: "usages", titre: "Viewer Leaflet", sousTitre: "GitHub Pages",
      description: "Carte, fiche parcelle, veille et couches ; site statique en TypeScript.",
      limite: "Charge tout le périmètre au démarrage.", x: col(5), y: 300 },
    { id: "qgis", logo: "qgis.png", couloir: "usages", titre: "QGIS et SIG", sousTitre: "Flux WMS",
      description: "Les couches s'ouvrent dans un SIG par l'URL du WMS.", x: col(5), y: 120 },
  ],
  liens: [
    { de: "cadastre", vers: "etl" },
    { de: "gpu", vers: "etl" },
    { de: "georisques", vers: "etl" },
    { de: "ddt", vers: "etl" },
    { de: "gpu", vers: "veille", secondaire: true },
    { de: "georisques", vers: "veille", secondaire: true },
    { de: "ddt", vers: "veille", secondaire: true },
    { de: "actions", vers: "veille", libelle: "déclenche" },
    { de: "actions", vers: "etl", libelle: "réintègre" },
    { de: "etl", vers: "controles" },
    { de: "veille", vers: "supabase", libelle: "journal" },
    { de: "etl", vers: "supabase", libelle: "charge" },
    { de: "controles", vers: "supabase", libelle: "anomalies" },
    { de: "supabase", vers: "geoserver", libelle: "vues diffusion" },
    { de: "supabase", vers: "api", libelle: "fonctions SQL" },
    { de: "geoserver", vers: "viewer", libelle: "WMS" },
    { de: "geoserver", vers: "qgis", libelle: "WMS" },
    { de: "api", vers: "viewer", libelle: "JSON" },
    { de: "ign", vers: "viewer", libelle: "fonds, adresses", secondaire: true },
  ],
};

export const CIBLE: Architecture = {
  noeuds: [
    { id: "nationaux", logo: "etalab.png", couloir: "sources", titre: "Fichiers nationaux", sousTitre: "Cadastre, GPU, COVADIS",
      description: "Millésimes départementaux ou nationaux chargés en masse, au lieu d'appels par commune.", nouveau: true, x: col(0), y: 70 },
    { id: "apis", couloir: "sources", titre: "API des producteurs", sousTitre: "GPU, Géorisques, DDT",
      description: "Réservées aux mises à jour ponctuelles détectées par la veille ; connecteurs décrits en configuration.", x: col(0), y: 200 },
    { id: "cog", logo: "insee.png", couloir: "sources", titre: "COG INSEE", sousTitre: "Référentiel des communes",
      description: "Liste des communes, fusions et rattachements, au lieu d'une liste écrite dans le code.", nouveau: true, x: col(0), y: 330 },
    { id: "s3", couloir: "sources", titre: "Stockage objet", sousTitre: "Copie brute des réponses",
      description: "Chaque réponse est conservée : on peut rejouer une intégration sans rappeler la source.", nouveau: true, x: col(0), y: 460 },
    { id: "ign", logo: "ign.png", couloir: "sources", titre: "Géoplateforme IGN", sousTitre: "Fonds et géocodage",
      description: "Inchangé, avec un fond de repli et une surveillance des quotas.", x: col(0), y: 590 },

    { id: "orchestrateur", couloir: "automatisation", titre: "Orchestrateur", sousTitre: "Airflow, Prefect, Dagster",
      description: "Enchaîne veille, intégration et contrôles par département ; historique et relances.", nouveau: true, x: col(1), y: 200 },
    { id: "supervision", logo: "grafana.jpg", couloir: "automatisation", titre: "Supervision", sousTitre: "Grafana, alertes",
      description: "Alertes en cas d'échec ou d'anomalie bloquante, sondes de disponibilité, tableaux de bord.", nouveau: true, x: col(1), y: 430 },

    { id: "veille", logo: "python.png", couloir: "traitement", titre: "Veille", sousTitre: "Empreintes par objet",
      description: "Détecte les objets nouveaux, modifiés ou supprimés, qui pilotent un chargement incrémental.", x: col(2), y: 90 },
    { id: "workers", logo: "python.png", couloir: "traitement", titre: "Workers ETL", sousTitre: "Parallèles, par département",
      description: "File de tâches traitée en parallèle, reprise sur erreur, respect des quotas des API.", nouveau: true, x: col(2), y: 250 },
    { id: "tampon", couloir: "traitement", titre: "Zone tampon", sousTitre: "Contrôles puis bascule",
      description: "Intégration et contrôles incrémentaux hors ligne, puis bascule d'un coup ; la version précédente reste en cas d'erreur.", nouveau: true, x: col(2), y: 420 },

    { id: "postgis", logo: "postgis.png", couloir: "stockage", titre: "PostGIS principal", sousTitre: "Partitionné par département",
      description: "Base dimensionnée, hébergée en France, partitions par département avec leurs index spatiaux.", x: col(3), y: 200 },
    { id: "replica", logo: "postgis.png", couloir: "stockage", titre: "Réplica en lecture", sousTitre: "Consultation",
      description: "Sert GeoServer et l'API ; les intégrations ne ralentissent plus la carte.", nouveau: true, x: col(3), y: 380 },
    { id: "sauvegardes", logo: "pgbackrest.png", couloir: "stockage", titre: "Sauvegardes", sousTitre: "pgBackRest, restauration testée",
      description: "Sauvegardes complètes et journaux de transactions, hors de l'hébergeur principal.", nouveau: true, x: col(3), y: 540 },

    { id: "geoserver", logo: "geoserver.png", couloir: "diffusion", titre: "GeoServer × N", sousTitre: "+ GeoWebCache",
      description: "Plusieurs instances derrière un répartiteur, tuiles en cache vidées seulement sur les zones modifiées.", x: col(4), y: 90 },
    { id: "tuiles", logo: "maplibre.png", couloir: "diffusion", titre: "Tuiles vectorielles", sousTitre: "Martin, PMTiles",
      description: "Rendu dans le navigateur, styles dynamiques, charge serveur réduite.", nouveau: true, x: col(4), y: 240 },
    { id: "api", couloir: "diffusion", titre: "API protégée", sousTitre: "Cache et quotas",
      description: "Limitation de débit, cache HTTP, passerelle d'API.", x: col(4), y: 390 },
    { id: "cdn", couloir: "diffusion", titre: "CDN", sousTitre: "Distribution des tuiles",
      description: "Sert les tuiles au plus près des utilisateurs et absorbe les pics.", nouveau: true, x: col(4), y: 540 },

    { id: "viewer", logo: "leaflet.png", couloir: "usages", titre: "Viewer", sousTitre: "Chargement par emprise",
      description: "Ne charge que ce qui est à l'écran ; recherche par commune, EPCI ou département.", x: col(5), y: 200 },
    { id: "sig", logo: "qgis.png", couloir: "usages", titre: "SIG partenaires", sousTitre: "WMS, OGC API Features",
      description: "Services ouverts aux SIG des partenaires.", x: col(5), y: 370 },
    { id: "catalogue", logo: "datagouv.png", couloir: "usages", titre: "Catalogue", sousTitre: "Métadonnées INSPIRE",
      description: "Données décrites et moissonnées par data.gouv.fr et le Géocatalogue.", nouveau: true, x: col(5), y: 520 },
  ],
  liens: [
    { de: "nationaux", vers: "workers", libelle: "chargement initial" },
    { de: "apis", vers: "veille", secondaire: true },
    { de: "apis", vers: "workers", libelle: "mises à jour" },
    { de: "cog", vers: "workers", secondaire: true },
    { de: "workers", vers: "s3", libelle: "réponses brutes", secondaire: true },
    { de: "orchestrateur", vers: "veille", libelle: "déclenche" },
    { de: "orchestrateur", vers: "workers", libelle: "répartit" },
    { de: "orchestrateur", vers: "supervision", libelle: "métriques", secondaire: true },
    { de: "veille", vers: "workers", libelle: "objets modifiés" },
    { de: "workers", vers: "tampon" },
    { de: "tampon", vers: "postgis", libelle: "bascule" },
    { de: "postgis", vers: "replica", libelle: "réplication" },
    { de: "postgis", vers: "sauvegardes", secondaire: true },
    { de: "replica", vers: "geoserver" },
    { de: "replica", vers: "tuiles" },
    { de: "replica", vers: "api" },
    { de: "geoserver", vers: "cdn", secondaire: true },
    { de: "tuiles", vers: "cdn" },
    { de: "cdn", vers: "viewer", libelle: "tuiles" },
    { de: "api", vers: "viewer", libelle: "JSON" },
    { de: "geoserver", vers: "sig", libelle: "WMS" },
    { de: "api", vers: "sig", libelle: "OGC API", secondaire: true },
    { de: "postgis", vers: "catalogue", libelle: "métadonnées", secondaire: true },
    { de: "ign", vers: "viewer", libelle: "fonds, adresses", secondaire: true },
    { de: "supervision", vers: "geoserver", libelle: "sondes", secondaire: true },
  ],
};

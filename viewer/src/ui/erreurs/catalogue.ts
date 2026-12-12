// Catalogue des défauts rencontrés dans les données sources et de leur traitement par l'ETL
// (etl/controles.py et scripts d'intégration). À tenir à jour quand un contrôle est ajouté.

/**
 * bloquant : la fiche parcelle serait fausse ou incomplète ; avertissement : défaut signalé ;
 * corrige / ecarte : traité à l'intégration, sans anomalie enregistrée ; rapport : compté au rapport d'intégration.
 */
export type Gravite = "bloquant" | "avertissement" | "corrige" | "ecarte" | "rapport";

export type Couche = "cadastre" | "plu" | "sup" | "ppr";

export const COUCHES: Record<Couche, string> = {
  cadastre: "Cadastre", plu: "Urbanisme (PLU)", sup: "Servitudes (SUP)", ppr: "Risques (PPR)",
};

export interface Defaut {
  /** Couches de données touchées par ce défaut */
  couches: Couche[];
  titre: string;
  donnees: string;
  traitement: string;
  gravite: Gravite;
  /** Précision sur la gravité (ex. bloquant dans certains cas) */
  nuance?: string;
  /** Code enregistré dans controle.anomalie */
  controle?: string;
}

export interface Categorie {
  id: string;
  titre: string;
  description: string;
  icone: string;
  defauts: Defaut[];
}

export const GRAVITES: Record<Gravite, { libelle: string; classe: string; description: string }> = {
  bloquant: { libelle: "Bloquant", classe: "danger", description: "La fiche parcelle serait fausse ou incomplète" },
  avertissement: { libelle: "Avertissement", classe: "attention", description: "Défaut signalé, sans effet sur la fiche" },
  corrige: { libelle: "Corrigé", classe: "ok", description: "Corrigé automatiquement à l'intégration" },
  ecarte: { libelle: "Écarté", classe: "neutre", description: "Objet inexploitable, non intégré" },
  rapport: { libelle: "Rapport", classe: "neutre", description: "Compté dans le rapport d'intégration" },
};

export const CATALOGUE: Categorie[] = [
  {
    id: "geometrie",
    titre: "Géométriques",
    description: "Formes invalides, mal typées ou mal placées.",
    icone: "⬡",
    defauts: [
      {
        couches: ["cadastre", "plu", "sup", "ppr"],
        titre: "Géométrie invalide (auto-intersection, anneau mal fermé, sommets en double…)",
        donnees: "Parcelles, zones PLU, prescriptions, informations, assiettes SUP, zones PPR",
        traitement: "Réparée sur place (ST_MakeValid), surfaces avant et après conservées",
        gravite: "avertissement", nuance: "Bloquant si la réparation est impossible", controle: "geometrie_invalide",
      },
      {
        couches: ["plu", "ppr"],
        titre: "Géométrie vide ou absente",
        donnees: "Prescriptions et informations PLU, zones PPR",
        traitement: "Objet écarté à l'intégration", gravite: "ecarte",
      },
      {
        couches: ["cadastre", "plu", "ppr"],
        titre: "Type de géométrie inattendu (Polygon au lieu de MultiPolygon, collection mixte)",
        donnees: "Parcelles, zones PLU, zones PPR",
        traitement: "Converti en MultiPolygon ; seuls les polygones d'une collection sont gardés", gravite: "corrige",
      },
      {
        couches: ["plu"],
        titre: "Dimension contraire à la forme déclarée (ligne dans une couche surfacique…)",
        donnees: "Zones, prescriptions et informations PLU",
        traitement: "Objet écarté", gravite: "ecarte",
      },
      {
        couches: ["plu"],
        titre: "Recouvrement de deux zones d'un même PLU",
        donnees: "Zones PLU",
        traitement: "Signalé, avec la surface recouverte",
        gravite: "avertissement", nuance: "Bloquant si les types de zone diffèrent sur plus de 100 m²", controle: "recouvrement",
      },
      {
        couches: ["plu"],
        titre: "Zone PLU hors de sa commune",
        donnees: "Zones PLU", traitement: "Signalée", gravite: "avertissement", controle: "hors_perimetre",
      },
      {
        couches: ["ppr"],
        titre: "Zone PPR hors des six communes",
        donnees: "Zones PPR", traitement: "Supprimée", gravite: "ecarte",
      },
      {
        couches: ["sup"],
        titre: "Assiette SUP en simple contact avec une commune (débord de calage)",
        donnees: "Assiettes SUP",
        traitement: "Non rattachée si moins de 1 % de l'assiette et moins de 1 ha (ou ligne de 1 m au plus) ; "
          + "écartée si elle ne touche plus aucune commune",
        gravite: "ecarte",
      },
      {
        couches: ["sup"],
        titre: "Assiette SUP reçue en double (plusieurs communes interrogées)",
        donnees: "Assiettes SUP", traitement: "Dédoublonnée par partition et identifiant", gravite: "corrige",
      },
    ],
  },
  {
    id: "texte",
    titre: "Textuels et attributaires",
    description: "Valeurs absentes, mal écrites ou hors nomenclature.",
    icone: "Aa",
    defauts: [
      {
        couches: ["cadastre", "plu", "sup", "ppr"],
        titre: "Champ vide (chaîne vide, NaN) au lieu d'une absence de valeur",
        donnees: "Toutes les sources", traitement: "Converti en valeur nulle", gravite: "corrige",
      },
      {
        couches: ["ppr"],
        titre: "Espaces parasites autour des valeurs",
        donnees: "Zonage PPR de l'Ardèche (format COVADIS)", traitement: "Espaces supprimés", gravite: "corrige",
      },
      {
        couches: ["sup", "ppr"],
        titre: "Casse incohérente des codes et des noms de champs (AC1 / ac1, ID_GASPAR)",
        donnees: "Assiettes SUP, zonage PPR de la Drôme", traitement: "Passés en minuscules", gravite: "corrige",
      },
      {
        couches: ["plu", "sup", "ppr"],
        titre: "Date mal formée ou impossible",
        donnees: "Documents et objets PLU, actes SUP (AAAAMMJJ), PPR (JJ/MM/AAAA)",
        traitement: "Remplacée par une date inconnue", gravite: "corrige",
      },
      {
        couches: ["plu"],
        titre: "Zone PLU sans libellé",
        donnees: "Zones PLU", traitement: "Libellé « (sans libellé) »", gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["plu"],
        titre: "Prescription ou information sans libellé",
        donnees: "Prescriptions et informations PLU", traitement: "Libellé « (sans libellé) »", gravite: "corrige",
      },
      {
        couches: ["plu"],
        titre: "Type de zone absent ou hors nomenclature CNIG",
        donnees: "Zones PLU", traitement: "Absent : remplacé par « ? » ; signalé dans les deux cas",
        gravite: "bloquant", controle: "valeur_inconnue",
      },
      {
        couches: ["plu"],
        titre: "Type de prescription ou d'information absent",
        donnees: "Prescriptions et informations PLU", traitement: "Remplacé par « ?? »",
        gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["cadastre"],
        titre: "Contenance cadastrale absente",
        donnees: "Parcelles", traitement: "Valeur nulle", gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["ppr"],
        titre: "Type de règlement PPR non reconnu",
        donnees: "Zones PPR", traitement: "Classé « autre » pour la couleur réglementaire", gravite: "corrige",
      },
      {
        couches: ["ppr"],
        titre: "Identifiant GASPAR du zonage absent de Géorisques",
        donnees: "Zones PPR (fichiers DDT)",
        traitement: "Zone écartée, identifiant listé dans le rapport d'intégration", gravite: "ecarte",
      },
    ],
  },
  {
    id: "completude",
    titre: "Complétude et cohérence",
    description: "Données manquantes ou contradictoires entre sources.",
    icone: "◔",
    defauts: [
      {
        couches: ["cadastre"],
        titre: "Commune sans aucune parcelle",
        donnees: "Cadastre", traitement: "Signalée", gravite: "bloquant", controle: "champ_manquant",
      },
      {
        couches: ["plu"],
        titre: "Commune non soumise au RNU mais sans zonage",
        donnees: "Zones PLU", traitement: "Signalée", gravite: "bloquant", controle: "champ_manquant",
      },
      {
        couches: ["plu"],
        titre: "Document d'urbanisme sans date d'approbation",
        donnees: "Documents PLU", traitement: "Signalé", gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["ppr"],
        titre: "PPR approuvé sans date d'approbation",
        donnees: "PPR", traitement: "Signalé", gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["ppr"],
        titre: "PPR approuvé ou anticipé sans zonage réglementaire disponible",
        donnees: "PPR", traitement: "Signalé", gravite: "avertissement", controle: "champ_manquant",
      },
      {
        couches: ["sup"],
        titre: "Assiette SUP sans acte associé",
        donnees: "Assiettes SUP", traitement: "Comptée dans le rapport d'intégration", gravite: "rapport",
      },
      {
        couches: ["cadastre"],
        titre: "Millésime du cadastre introuvable",
        donnees: "Parcelles", traitement: "Source notée « millésime inconnu »", gravite: "corrige",
      },
    ],
  },
  {
    id: "transmission",
    titre: "Transmission des sources",
    description: "Réponses incomplètes des API : rien n'est chargé à moitié.",
    icone: "⇄",
    defauts: [
      {
        couches: ["plu", "sup"],
        titre: "Réponse d'API tronquée (moins d'objets reçus que le total annoncé, plafond de 5 000)",
        donnees: "API Carto GPU (PLU, SUP)",
        traitement: "Intégration interrompue, aucune donnée partielle chargée", gravite: "bloquant",
      },
      {
        couches: ["ppr"],
        titre: "Pagination non prévue",
        donnees: "API Géorisques (PPR)", traitement: "Intégration interrompue", gravite: "bloquant",
      },
    ],
  },
];

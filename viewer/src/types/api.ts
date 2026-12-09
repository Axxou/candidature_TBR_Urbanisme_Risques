// Types des réponses de l'API REST Supabase (fonctions de sql/03_fiche_parcelle.sql
// et sql/05_viewer.sql). Les dates arrivent en texte ISO (« 2023-11-06 » ou horodatage).
import type { Geometry, MultiPolygon, Polygon, FeatureCollection } from "geojson";

/** Traçabilité portée par chaque élément de la fiche */
export interface Source {
  source?: string | null;
  date_source?: string | null;
  date_integration?: string | null;
}

/** Intersection avec la parcelle */
export interface Intersection {
  part_pct?: number | null;
  /** Moins de 2 % de la parcelle : décalage probable entre cadastre et plan */
  marginale?: boolean;
}

// ---------------------------------------------------------------------------
// fiche_parcelle(p_idu) et parcelle_au_point(p_lon, p_lat)
// ---------------------------------------------------------------------------
export interface Parcelle extends Source {
  idu: string;
  insee: string;
  commune: string;
  section: string;
  numero: string;
  contenance_m2: number | null;
  surface_calculee_m2: number | null;
}

export interface DocumentUrbanisme {
  type: string;
  approuve_le: string | null;
  publie_gpu_le: string | null;
  lien: string | null;
}

export interface ZoneUrba extends Source, Intersection {
  libelle: string;
  libelle_long?: string | null;
  type: string;
  type_libelle?: string | null;
  couleur?: string | null;
  reglement?: string | null;
}

/** Prescription ou information du PLU */
export interface ObjetUrba extends Source, Intersection {
  libelle: string;
  /** surf : surfacique, lin : linéaire, autre : ponctuel */
  forme: "surf" | "lin" | string;
  longueur_m?: number | null;
  texte?: string | null;
  piece?: string | null;
}

export interface Urbanisme {
  statut: { rnu: boolean } | null;
  document: DocumentUrbanisme | null;
  zones: ZoneUrba[];
  prescriptions: ObjetUrba[];
  informations: ObjetUrba[];
}

export interface ActeSup {
  intitule: string;
  date_decision?: string | null;
}

export interface Servitude extends Source, Intersection {
  categorie: string;
  categorie_libelle?: string | null;
  nom: string;
  actes?: ActeSup[] | null;
}

export type CouleurPpr = "rouge" | "bleu" | "blanc";

export interface ZonePpr extends Source, Intersection {
  code: string;
  nom: string;
  couleur: CouleurPpr | string | null;
}

/** PPR dont un zonage réglementaire touche la parcelle */
export interface PprZonage {
  ppr: string;
  id_gaspar: string;
  etat: string;
  approuve_le: string | null;
  risques: string[] | null;
  reglement: string | null;
  zones: ZonePpr[];
}

/** PPR de la commune, que la parcelle soit concernée ou non */
export interface PprCommune {
  ppr: string;
  famille: string;
  etat: string;
  approuve_le: string | null;
  prescrit_le: string | null;
  risques: string[] | null;
  parcelle_en_zone: boolean;
  zonage_disponible: boolean;
}

export interface Risques {
  zones_reglementaires: PprZonage[];
  ppr_commune: PprCommune[];
}

export interface Anomalie {
  gravite: "bloquant" | "avertissement" | string;
  message: string;
}

export interface FicheParcelle {
  parcelle: Parcelle;
  geometrie: Geometry;
  urbanisme: Urbanisme;
  servitudes: Servitude[];
  risques: Risques;
  anomalies: Anomalie[];
  meta: {
    avertissement: string;
    regle_marginale: string;
    genere_le: string;
  };
}

export interface ParcelleAuPoint {
  idu: string;
}

// ---------------------------------------------------------------------------
// perimetre()
// ---------------------------------------------------------------------------
export interface Perimetre extends FeatureCollection {
  /** Union des communes : sert au masque et au contour */
  union: Polygon | MultiPolygon;
}

// ---------------------------------------------------------------------------
// journal_veille(p_insee)
// ---------------------------------------------------------------------------
export interface Commune {
  insee: string;
  nom: string;
}

export type StatutPassage = "ok" | "partiel" | "echec" | "en_cours";

export interface PassageVeille {
  debut: string;
  statut: StatutPassage | string;
  declencheur: "cron" | string;
  initialisation: boolean;
  nb_verifications: number;
  nb_changements: number;
  nb_erreurs: number;
}

export type TypeEvenement = "nouveau" | "modifie" | "disparu" | "erreur";

export interface EvenementVeille {
  evenement: TypeEvenement | string;
  commune: string;
  theme: string;
  source: string;
  resume: string;
  detecte_le: string;
  a_integrer: boolean;
  integre_le: string | null;
  champs_modifies: string[] | null;
}

export interface JournalVeille {
  communes: Commune[];
  passages: PassageVeille[];
  a_integrer: number;
  journal: EvenementVeille[];
}

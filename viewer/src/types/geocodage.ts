// Réponse du service de géocodage de la Géoplateforme (Base adresse nationale)
import type { Feature, Point } from "geojson";

export type TypeAdresse = "housenumber" | "street" | "locality" | "municipality";

export type Adresse = Feature<Point, {
  label: string;
  context: string;
  type: TypeAdresse | string;
}>;

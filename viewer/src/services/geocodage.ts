// Recherche d'adresse : Base adresse nationale, service de géocodage de la Géoplateforme.
import { CONFIG } from "../config";
import type { Adresse } from "../types/geocodage";

export async function chercherAdresses(texte: string, limite = 6): Promise<Adresse[]> {
  const params = new URLSearchParams({
    q: texte,
    limit: String(limite),
    lat: String(CONFIG.centre.lat),
    lon: String(CONFIG.centre.lon),
  });
  const reponse = await fetch(`${CONFIG.geocodageUrl}?${params}`);
  if (!reponse.ok) throw new Error("Service d'adresses indisponible");
  const donnees = (await reponse.json()) as { features: Adresse[] };
  return donnees.features;
}

/** Niveau de zoom adapté à la précision de l'adresse trouvée */
export function zoomPourAdresse(adresse: Adresse): number {
  switch (adresse.properties.type) {
    case "housenumber": return 18;
    case "street": return 17;
    default: return 14;
  }
}

/** Une adresse précise désigne une parcelle : on ouvre directement sa fiche. */
export function designeUneParcelle(adresse: Adresse): boolean {
  return ["housenumber", "locality"].includes(adresse.properties.type);
}

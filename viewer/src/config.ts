// Configuration publique du viewer.
// La clé « publishable » de Supabase est faite pour être publiée : elle ne donne accès
// qu'aux fonctions ouvertes au rôle anon (fiche_parcelle, parcelle_au_point, perimetre,
// journal_veille) ; les tables restent fermées (RLS). Ne jamais mettre ici la clé secrète.
export const CONFIG = {
  supabaseUrl: "https://xvleafahpcojrtuiaayj.supabase.co",
  supabaseKey: "sb_publishable_QU35KBl4pmG9R-uZxitSqg_GExDi_64",
  wmsUrl: "https://poc-tbr-geomaticien.duckdns.org/geoserver/poc/wms",
  geocodageUrl: "https://data.geopf.fr/geocodage/search",
  wmtsUrl: "https://data.geopf.fr/wmts",
  /** Centre du périmètre, pour la vue initiale et pour orienter le géocodage */
  centre: { lat: 44.56, lon: 4.72 },
} as const;

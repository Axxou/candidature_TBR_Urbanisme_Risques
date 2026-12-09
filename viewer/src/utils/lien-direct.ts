// Liens directs dans l'adresse de la page :
// #parcelle=07319000BM0190, #onglet=veille, #onglet=couches

export type NomOnglet = "fiche" | "veille" | "couches";

export interface LienDirect {
  parcelle: string | null;
  onglet: NomOnglet | null;
}

const ONGLETS_DIRECTS: readonly string[] = ["veille", "couches"];

export function lireLienDirect(hash = location.hash): LienDirect {
  const params = new URLSearchParams(hash.slice(1));
  const onglet = params.get("onglet");
  return {
    parcelle: params.get("parcelle"),
    onglet: onglet && ONGLETS_DIRECTS.includes(onglet) ? (onglet as NomOnglet) : null,
  };
}

export function ecrireLienParcelle(idu: string): void {
  history.replaceState(null, "", `#parcelle=${encodeURIComponent(idu)}`);
}

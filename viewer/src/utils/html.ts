// Sécurité du HTML généré : toute valeur venant de l'API passe par ces fonctions.

const ENTITES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};

export function echapper(valeur: unknown): string {
  return String(valeur ?? "").replace(/[&<>"']/g, (c) => ENTITES[c] ?? c);
}

/** URL http(s) seulement (pas de javascript:), sinon null */
export function lienSur(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/** Couleur hexadécimale seulement, sinon gris neutre */
export function couleurSure(couleur: string | null | undefined): string {
  return couleur && /^#[0-9a-f]{3,8}$/i.test(couleur) ? couleur : "#9aa3af";
}

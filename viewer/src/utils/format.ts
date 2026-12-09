// Mise en forme des dates et des nombres (français)

/** « 2023-11-06 » ou horodatage ISO → « 06/11/2023 » ; « — » si vide */
export function date(valeur: string | null | undefined): string {
  if (!valeur) return "—";
  // Date sans heure : lue telle quelle, sans décalage de fuseau
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valeur);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(valeur);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("fr-FR");
}

export function dateHeure(valeur: string | null | undefined): string {
  const d = new Date(valeur ?? "");
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

export function nombre(n: number | null | undefined): string {
  return n == null ? "—" : Number(n).toLocaleString("fr-FR");
}

export function pourcent(n: number | null | undefined): string {
  return n == null ? "" : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
}

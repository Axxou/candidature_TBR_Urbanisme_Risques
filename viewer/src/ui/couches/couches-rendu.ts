// Gabarits HTML de l'onglet « Couches »
import type { Couche } from "../../carte/couches";
import type { Fond } from "../../carte/fonds";
import { echapper } from "../../utils/html";

export function rendreFonds(fonds: readonly Fond[], idActif: string): string {
  return fonds.map((f) => `
    <label><input type="radio" name="fond" value="${echapper(f.id)}" ${f.id === idActif ? "checked" : ""}>
      ${echapper(f.titre)}</label>`).join("");
}

export function rendreCouche(c: Couche, urlLegende: string): string {
  return `
    <div class="ligne">
      <label><input type="checkbox" ${c.actif ? "checked" : ""}> ${echapper(c.titre)}</label>
      <input type="range" min="0" max="1" step="0.05" value="${c.opacite}" aria-label="Opacité : ${echapper(c.titre)}">
    </div>
    <p class="detail">${echapper(c.detail)}</p>
    <details><summary>Légende</summary>
      <img loading="lazy" alt="Légende : ${echapper(c.titre)}" src="${echapper(urlLegende)}">
    </details>`;
}

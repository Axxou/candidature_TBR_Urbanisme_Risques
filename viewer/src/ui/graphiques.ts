// Petits graphiques en HTML/CSS partagés par les pages catalogue (« Coquilles / Erreurs », « Amélioration »)
// et filtre commun : tout élément [data-choix] filtre les cartes [data-filtre] de la page.
import { echapper } from "../utils/html";

export interface Segment {
  cle: string;
  libelle: string;
  valeur: number;
  /** Classe de couleur : danger, attention, ok, neutre */
  classe: string;
}

/** Barre empilée (parts d'un total) avec sa légende ; chaque segment filtre les cartes */
export function barreRepartition(segments: Segment[], unite: string): string {
  const total = segments.reduce((s, x) => s + x.valeur, 0);
  const visibles = segments.filter((s) => s.valeur > 0);
  return `
    <div class="barre-repartition" role="group" aria-label="Répartition">
      ${visibles.map((s) => `
        <button type="button" class="segment ${s.classe}" style="flex-grow:${s.valeur}" data-choix="${s.cle}"
                title="${echapper(`${s.libelle} : ${s.valeur} ${unite} sur ${total}`)}">
          <span>${s.valeur}</span></button>`).join("")}
    </div>
    <ul class="legende">
      ${visibles.map((s) => `
        <li><span class="pastille ${s.classe}" aria-hidden="true"></span>${echapper(s.libelle)}
          <strong>${Math.round((100 * s.valeur) / total)} %</strong></li>`).join("")}
    </ul>`;
}

export interface Axe {
  cle: string;
  libelle: string;
  classe?: string;
}

/**
 * Matrice de comptage (lignes × colonnes) en carte de chaleur d'une seule teinte :
 * plus la case est foncée, plus le nombre est grand. Le nombre est toujours écrit.
 */
export function matrice(lignes: Axe[], colonnes: Axe[], valeur: (l: string, c: string) => number,
                        titreLignes: string, unite: string): string {
  const valeurs = lignes.flatMap((l) => colonnes.map((c) => valeur(l.cle, c.cle)));
  const max = Math.max(1, ...valeurs);
  const totalLigne = (l: string) => colonnes.reduce((s, c) => s + valeur(l, c.cle), 0);
  const maxLigne = Math.max(1, ...lignes.map((l) => totalLigne(l.cle)));

  return `
    <table class="matrice">
      <thead><tr><th scope="col">${echapper(titreLignes)}</th>
        ${colonnes.map((c) => `<th scope="col"><button type="button" class="entete-col" data-choix="${c.cle}">
          <span class="pastille ${c.classe ?? ""}" aria-hidden="true"></span>${echapper(c.libelle)}</button></th>`).join("")}
        <th scope="col">Total</th></tr></thead>
      <tbody>
        ${lignes.map((l) => {
          const t = totalLigne(l.cle);
          return `<tr><th scope="row">${echapper(l.libelle)}</th>
            ${colonnes.map((c) => {
              const v = valeur(l.cle, c.cle);
              const intensite = v / max;
              return `<td class="case${v ? "" : " vide"}${intensite > .7 ? " fonce" : ""}"
                          style="--t:${intensite.toFixed(2)}"
                          title="${echapper(`${l.libelle} · ${c.libelle} : ${v} ${unite}`)}">${v || "·"}</td>`;
            }).join("")}
            <td class="total"><span class="mini-barre" style="width:${(100 * t) / maxLigne}%"></span><b>${t}</b></td></tr>`;
        }).join("")}
      </tbody>
    </table>`;
}

/** Filtre des cartes d'une page : tuiles, segments et en-têtes de matrice partagent la même sélection */
export function installerFiltre(racine: HTMLElement): (choix: string) => void {
  const appliquer = (choix: string) => {
    for (const el of racine.querySelectorAll<HTMLElement>("[data-choix]")) {
      el.setAttribute("aria-pressed", String(el.dataset.choix === choix));
    }
    for (const li of racine.querySelectorAll<HTMLElement>(".item-catalogue")) {
      li.hidden = choix !== "" && li.dataset.filtre !== choix;
    }
    // Une catégorie sans carte visible est masquée
    for (const section of racine.querySelectorAll<HTMLElement>(".categorie-catalogue")) {
      section.hidden = !section.querySelector(".item-catalogue:not([hidden])");
    }
  };
  racine.addEventListener("click", (e) => {
    const cible = (e.target as Element).closest<HTMLElement>("[data-choix]");
    if (!cible) return;
    const choix = cible.dataset.choix ?? "";
    // Un second clic sur la sélection en cours la retire
    appliquer(cible.getAttribute("aria-pressed") === "true" && choix !== "" ? "" : choix);
  });
  appliquer("");
  return appliquer;
}

/** Amène une carte à l'écran et la met brièvement en évidence */
export function montrerCarte(racine: HTMLElement, id: string, reinitialiser: () => void): void {
  const carte = racine.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
  if (!carte) return;
  if (carte.hidden) reinitialiser();
  carte.scrollIntoView({ behavior: "smooth", block: "center" });
  carte.classList.remove("eclair");
  void carte.offsetWidth; // relance l'animation
  carte.classList.add("eclair");
}

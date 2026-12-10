// Sections de l'application : la carte, et des pages qui la recouvrent sous l'en-tête.
// Pour ajouter une page : un bouton [data-section="x"] et une <section class="page" id="page-x"> dans index.html.
import { element } from "../utils/dom";

const CARTE = "carte";

export class Sections {
  private readonly boutons = [...document.querySelectorAll<HTMLButtonElement>(".section[data-section]")];
  private readonly pages = [...document.querySelectorAll<HTMLElement>(".page")];
  private readonly vueCarte = [element("#carte"), element("#panneau")];

  constructor() {
    for (const bouton of this.boutons) {
      bouton.addEventListener("click", () => this.ouvrir(bouton.dataset.section ?? CARTE));
    }
  }

  ouvrirCarte(): void {
    this.ouvrir(CARTE);
  }

  private ouvrir(nom: string): void {
    for (const bouton of this.boutons) {
      if (bouton.dataset.section === nom) bouton.setAttribute("aria-current", "page");
      else bouton.removeAttribute("aria-current");
    }
    for (const page of this.pages) page.hidden = page.id !== `page-${nom}`;
    // La carte reste en place sous la page (Leaflet garde sa taille et sa position), mais inaccessible
    for (const el of this.vueCarte) el.inert = nom !== CARTE;
  }
}

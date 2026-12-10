// Menu du bouton « Carte » : active ou désactive les outils de la carte.
// Utilisable seulement quand la section « carte » est active (aria-current, géré par Sections).
// Souris : s'ouvre au survol. Tactile et clavier (pas de survol) : s'ouvre à l'appui sur le bouton.
import { element } from "../utils/dom";

export type OptionCarte = "recherche" | "ia";

export class MenuCarte {
  private readonly racine = element("#menu-carte");
  private readonly bouton = element<HTMLButtonElement>("#bouton-carte");
  private readonly liste = element("#options-carte");
  private readonly options: HTMLButtonElement[];
  private dernierPointeur = "";

  constructor(private readonly surChangement: (option: OptionCarte, actif: boolean) => void) {
    this.options = [...this.liste.querySelectorAll<HTMLButtonElement>("[data-option]")];
    for (const option of this.options) option.addEventListener("click", () => this.basculer(option));

    this.racine.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") this.ouvrir(true); });
    this.racine.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") this.ouvrir(false); });
    this.bouton.addEventListener("pointerdown", (e) => { this.dernierPointeur = e.pointerType; });
    this.bouton.addEventListener("click", () => {
      // Souris : le curseur est déjà sur le bouton, la liste s'ouvre dès que le clic a activé la section
      this.ouvrir(this.dernierPointeur === "mouse" || !this.estOuvert);
      this.dernierPointeur = "";
    });

    this.racine.addEventListener("keydown", (e) => this.surTouche(e));
    this.racine.addEventListener("focusout", (e) => {
      if (e.relatedTarget && !this.racine.contains(e.relatedTarget as Node)) this.ouvrir(false);
    });
    document.addEventListener("pointerdown", (e) => {
      if (!this.racine.contains(e.target as Node)) this.ouvrir(false);
    });
    // La liste est en position fixe : elle ne suivrait pas le bouton
    window.addEventListener("resize", () => this.ouvrir(false));
    element(".sections").addEventListener("scroll", () => this.ouvrir(false));
  }

  private basculer(option: HTMLButtonElement): void {
    const actif = option.getAttribute("aria-checked") !== "true";
    option.setAttribute("aria-checked", String(actif));
    this.surChangement(option.dataset.option as OptionCarte, actif);
  }

  private get estOuvert(): boolean {
    return this.bouton.getAttribute("aria-expanded") === "true";
  }

  /** La feuille de style affiche la liste, avec sa transition, d'après aria-expanded */
  private ouvrir(demande: boolean): void {
    const ouvert = demande && this.bouton.hasAttribute("aria-current");
    if (ouvert) this.placer();
    this.bouton.setAttribute("aria-expanded", String(ouvert));
  }

  /** Position fixe : la barre de sections défile, elle couperait une liste en position absolue */
  private placer(): void {
    const { left, bottom } = this.bouton.getBoundingClientRect();
    this.liste.style.left = `${left}px`;
    this.liste.style.top = `${bottom}px`;
  }

  private surTouche(e: KeyboardEvent): void {
    if (e.key === "Escape" && this.estOuvert) {
      this.bouton.focus();
      this.ouvrir(false);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      this.ouvrir(true);
      const n = this.options.length;
      const i = this.options.indexOf(document.activeElement as HTMLButtonElement);
      const suivant = e.key === "ArrowDown" ? (i + 1) % n : (Math.max(i, 0) - 1 + n) % n;
      this.options[suivant]?.focus();
    }
  }
}

// Champ de recherche d'adresse avec suggestions (combobox accessible au clavier)
import { chercherAdresses } from "../../services/geocodage";
import type { Adresse } from "../../types/geocodage";
import { element } from "../../utils/dom";
import { echapper } from "../../utils/html";

const DELAI_SAISIE_MS = 250;
const LONGUEUR_MIN = 3;

export class RechercheAdresse {
  private readonly champ = element<HTMLInputElement>("#adresse");
  private readonly liste = element<HTMLUListElement>("#suggestions");
  private resultats: Adresse[] = [];
  private choix = -1;
  private minuterie: number | undefined;

  constructor(private readonly surChoix: (adresse: Adresse) => void) {
    this.champ.addEventListener("input", () => this.surSaisie());
    this.champ.addEventListener("keydown", (e) => this.surTouche(e));
    this.champ.addEventListener("blur", () => setTimeout(() => this.fermer(), 150));
    this.liste.addEventListener("mousedown", (e) => {
      const li = (e.target as HTMLElement).closest<HTMLLIElement>("li[data-index]");
      if (!li) return;
      e.preventDefault();
      this.choisir(Number(li.dataset.index));
    });
    element("form.recherche").addEventListener("submit", (e) => e.preventDefault());
  }

  /** Désactivé, le champ reste visible mais grisé ; le texte saisi est conservé. */
  activer(actif: boolean): void {
    this.champ.disabled = !actif;
    clearTimeout(this.minuterie);
    this.fermer();
  }

  private surSaisie(): void {
    clearTimeout(this.minuterie);
    const texte = this.champ.value.trim();
    if (texte.length < LONGUEUR_MIN) {
      this.fermer();
      return;
    }
    this.minuterie = window.setTimeout(() => void this.chercher(texte), DELAI_SAISIE_MS);
  }

  private async chercher(texte: string): Promise<void> {
    try {
      const resultats = await chercherAdresses(texte);
      // Saisie modifiée ou recherche désactivée entre-temps
      if (this.champ.disabled || this.champ.value.trim() !== texte) return;
      this.resultats = resultats;
      this.choix = -1;
      this.ouvrir(resultats.length
        ? resultats.map((a, i) => `
            <li role="option" id="sugg-${i}" data-index="${i}" aria-selected="false">${echapper(a.properties.label)}
              <small>${echapper(a.properties.context)}</small></li>`).join("")
        : '<li role="option" aria-disabled="true">Aucune adresse trouvée</li>');
    } catch {
      if (this.champ.disabled) return;
      this.resultats = [];
      this.ouvrir('<li role="option" aria-disabled="true">Service d\'adresses indisponible</li>');
    }
  }

  private surTouche(e: KeyboardEvent): void {
    const n = this.resultats.length;
    if (this.liste.hidden || !n) return;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); this.surligner((this.choix + 1) % n); break;
      case "ArrowUp": e.preventDefault(); this.surligner((this.choix - 1 + n) % n); break;
      case "Escape": this.fermer(); break;
      case "Enter": e.preventDefault(); this.choisir(Math.max(this.choix, 0)); break;
    }
  }

  private choisir(index: number): void {
    const adresse = this.resultats[index];
    if (!adresse) return;
    this.champ.value = adresse.properties.label;
    this.fermer();
    this.surChoix(adresse);
  }

  private surligner(index: number): void {
    this.choix = index;
    this.liste.querySelectorAll("li").forEach((li, k) => li.setAttribute("aria-selected", String(k === index)));
    this.champ.setAttribute("aria-activedescendant", `sugg-${index}`);
  }

  private ouvrir(html: string): void {
    this.liste.innerHTML = html;
    this.liste.hidden = false;
    this.champ.setAttribute("aria-expanded", "true");
  }

  private fermer(): void {
    this.liste.hidden = true;
    this.champ.setAttribute("aria-expanded", "false");
    this.champ.removeAttribute("aria-activedescendant");
  }
}

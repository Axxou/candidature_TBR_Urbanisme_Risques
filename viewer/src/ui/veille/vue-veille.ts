// Onglet « Veille » : journal des changements détectés, filtre par commune, compteur
import { api } from "../../services/api";
import type { Commune } from "../../types/api";
import { element } from "../../utils/dom";
import { messageErreur, rendreAttente, rendreErreur } from "../messages";
import { rendreVeille } from "./veille-rendu";

export class VueVeille {
  private readonly contenu = element("#veille-contenu");
  private readonly filtre = element<HTMLSelectElement>("#filtre-commune");
  private readonly compteur = element("#compteur-veille");

  constructor() {
    this.filtre.addEventListener("change", () => void this.charger());
  }

  async charger(): Promise<void> {
    this.contenu.innerHTML = rendreAttente("Chargement du journal…");
    const insee = this.filtre.value || null;
    try {
      const veille = await api.journalVeille(insee);
      this.remplirFiltre(veille.communes);
      // Le compteur de l'onglet porte sur toutes les communes
      if (!insee) this.majCompteur(veille.a_integrer);
      this.contenu.innerHTML = rendreVeille(veille, insee !== null);
    } catch (err) {
      this.contenu.innerHTML = rendreErreur(messageErreur(err));
    }
  }

  private remplirFiltre(communes: Commune[]): void {
    if (this.filtre.options.length > 1) return; // déjà rempli
    for (const c of communes) this.filtre.add(new Option(`${c.nom} (${c.insee})`, c.insee));
  }

  private majCompteur(n: number): void {
    this.compteur.hidden = !n;
    this.compteur.textContent = String(n);
    this.compteur.title = `${n} changement(s) à intégrer`;
  }
}

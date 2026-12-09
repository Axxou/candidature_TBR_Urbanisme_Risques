// Onglet « Parcelle » : chargement de la fiche (clic, exemple, adresse, lien direct)
import type { LatLng } from "leaflet";
import type { Selection } from "../../carte/selection";
import { api } from "../../services/api";
import { element, SuiviDemandes } from "../../utils/dom";
import { ecrireLienParcelle } from "../../utils/lien-direct";
import { messageErreur, rendreAttente, rendreErreur } from "../messages";
import type { Panneau } from "../panneau";
import { rendreAccueil, rendreAucuneParcelle, rendreFiche, type Exemple } from "./fiche-rendu";

const EXEMPLES: readonly Exemple[] = [
  { idu: "26198000ZB0618", titre: "Montélimar : zone urbaine", detail: "Zone UI du PLU" },
  { idu: "26339000ZM0076", titre: "Savasse : zone agricole", detail: "Zone A, PPR et servitude PM1" },
  { idu: "07319000BM0190", titre: "Le Teil : zone rouge du PPRi", detail: "Inondation, risque fort" },
  { idu: "26198000AS0352", titre: "Montélimar : site patrimonial", detail: "Servitude AC4 (SPR)" },
];

export class VueFiche {
  private readonly vue = element("#vue-fiche");
  private readonly demandes = new SuiviDemandes();

  constructor(
    private readonly panneau: Panneau,
    private readonly selection: Selection,
  ) {}

  afficherAccueil(): void {
    this.vue.innerHTML = rendreAccueil(EXEMPLES);
    this.vue.querySelectorAll<HTMLButtonElement>("[data-idu]").forEach((bouton) =>
      bouton.addEventListener("click", () => this.chargerFiche(bouton.dataset.idu ?? "", true)));
  }

  /** Clic sur la carte ou adresse trouvée : cherche la parcelle sous le point */
  async chargerParPoint(position: LatLng): Promise<void> {
    const n = this.demandes.nouvelle();
    this.panneau.ouvrirOnglet("fiche");
    this.vue.innerHTML = rendreAttente("Recherche de la parcelle…");
    try {
      const parcelle = await api.parcelleAuPoint(position.lng, position.lat);
      if (this.demandes.estPerimee(n)) return;
      if (!parcelle) {
        this.selection.effacerParcelle();
        this.vue.innerHTML = rendreAucuneParcelle();
        return;
      }
      await this.chargerFiche(parcelle.idu, false, n);
    } catch (err) {
      if (!this.demandes.estPerimee(n)) this.afficherErreur(err);
    }
  }

  async chargerFiche(idu: string, zoomer: boolean, n = this.demandes.nouvelle()): Promise<void> {
    this.panneau.ouvrirOnglet("fiche");
    this.vue.innerHTML = rendreAttente(`Chargement de la fiche ${idu}…`);
    try {
      const fiche = await api.ficheParcelle(idu);
      if (this.demandes.estPerimee(n)) return;
      if (!fiche) {
        this.vue.innerHTML = rendreErreur(`Parcelle ${idu} inconnue (communes du périmètre uniquement).`);
        return;
      }
      this.selection.afficherParcelle(fiche.geometrie, zoomer);
      ecrireLienParcelle(fiche.parcelle.idu);
      this.vue.innerHTML = rendreFiche(fiche);
      this.vue.scrollTop = 0;
      this.vue.querySelector<HTMLButtonElement>("#copier-lien")
        ?.addEventListener("click", (e) => this.copierLien(e.currentTarget as HTMLButtonElement));
    } catch (err) {
      if (!this.demandes.estPerimee(n)) this.afficherErreur(err);
    }
  }

  private afficherErreur(err: unknown): void {
    this.vue.innerHTML = rendreErreur(messageErreur(err));
  }

  private async copierLien(bouton: HTMLButtonElement): Promise<void> {
    try {
      await navigator.clipboard.writeText(location.href);
      bouton.textContent = "Lien copié";
    } catch {
      bouton.textContent = "Copie impossible : utilisez l'adresse de la page";
    }
  }
}

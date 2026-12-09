// Panneau latéral : onglets (navigation au clavier) et repli sur mobile
import type * as L from "leaflet";
import { element } from "../utils/dom";
import type { NomOnglet } from "../utils/lien-direct";

export class Panneau {
  private readonly racine = element("#panneau");
  private readonly boutonReplier = element<HTMLButtonElement>("#replier");
  private readonly onglets: HTMLButtonElement[];

  constructor(private readonly carte: L.Map) {
    this.onglets = [...this.racine.querySelectorAll<HTMLButtonElement>('[role="tab"]')];

    this.onglets.forEach((onglet, i) => {
      onglet.addEventListener("click", () => this.ouvrirOnglet(onglet.id.replace("onglet-", "") as NomOnglet));
      onglet.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
        const decalage = e.key === "ArrowRight" ? 1 : this.onglets.length - 1;
        const suivant = this.onglets[(i + decalage) % this.onglets.length];
        suivant?.focus();
        suivant?.click();
      });
    });

    this.boutonReplier.addEventListener("click", () => this.deplier(this.estReplie));
  }

  get estReplie(): boolean {
    return this.racine.classList.contains("replie");
  }

  ouvrirOnglet(nom: NomOnglet): void {
    for (const onglet of this.onglets) {
      const actif = onglet.id === `onglet-${nom}`;
      onglet.setAttribute("aria-selected", String(actif));
      onglet.tabIndex = actif ? 0 : -1;
      element(`#${onglet.getAttribute("aria-controls")}`).hidden = !actif;
    }
    this.deplier(true);
  }

  deplier(ouvert: boolean): void {
    this.racine.classList.toggle("replie", !ouvert);
    this.boutonReplier.setAttribute("aria-expanded", String(ouvert));
    this.boutonReplier.setAttribute("aria-label", ouvert ? "Replier le panneau" : "Déplier le panneau");
    // La carte change de taille avec le panneau
    setTimeout(() => this.carte.invalidateSize(), 50);
  }
}

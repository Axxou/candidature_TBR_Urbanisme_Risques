// Onglet « Couches » : choix du fond, affichage et opacité des couches WMS, légendes
import { CONFIG } from "../../config";
import { urlLegende, type GestionCouches } from "../../carte/couches";
import type { GestionFonds } from "../../carte/fonds";
import { element } from "../../utils/dom";
import { rendreCouche, rendreFonds } from "./couches-rendu";

export class VueCouches {
  constructor(
    private readonly fonds: GestionFonds,
    private readonly couches: GestionCouches,
  ) {}

  construire(): void {
    this.construireFonds();
    this.construireCouches();
    element("#url-wms").textContent = CONFIG.wmsUrl;
  }

  private construireFonds(): void {
    const conteneur = element("#fonds");
    conteneur.innerHTML = rendreFonds(this.fonds.fonds, this.fonds.idActif);
    conteneur.addEventListener("change", (e) => {
      this.fonds.afficher((e.target as HTMLInputElement).value);
    });
  }

  private construireCouches(): void {
    const liste = element("#couches");
    // Liste affichée de la couche du dessus à celle du dessous
    for (const c of [...this.couches.couches].reverse()) {
      const li = document.createElement("li");
      li.innerHTML = rendreCouche(c, urlLegende(c.id));
      element<HTMLInputElement>('[type="checkbox"]', li).addEventListener("change", (e) =>
        this.couches.afficher(c.id, (e.target as HTMLInputElement).checked));
      element<HTMLInputElement>('[type="range"]', li).addEventListener("input", (e) =>
        this.couches.regler(c.id, Number((e.target as HTMLInputElement).value)));
      liste.append(li);
    }
  }
}

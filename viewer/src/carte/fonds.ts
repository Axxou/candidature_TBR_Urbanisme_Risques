// Fonds de carte IGN (WMTS de la Géoplateforme)
import * as L from "leaflet";
import { CONFIG } from "../config";

export interface Fond {
  id: string;
  titre: string;
  couche: L.TileLayer;
}

function coucheIgn(nom: string, format: "image/png" | "image/jpeg"): L.TileLayer {
  const url = `${CONFIG.wmtsUrl}?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal`
    + `&TILEMATRIXSET=PM&LAYER=${nom}&FORMAT=${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
  return L.tileLayer(url, {
    maxZoom: 20,
    maxNativeZoom: 19,
    attribution: 'Fonds © <a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN</a>',
  });
}

/** Un seul fond affiché à la fois */
export class GestionFonds {
  readonly fonds: readonly Fond[];
  private actif: Fond;

  constructor(private readonly carte: L.Map) {
    const plan: Fond = { id: "plan", titre: "Plan IGN", couche: coucheIgn("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png") };
    const ortho: Fond = { id: "ortho", titre: "Photos aériennes", couche: coucheIgn("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg") };
    this.fonds = [plan, ortho];
    this.actif = plan;
    plan.couche.addTo(carte);
  }

  get idActif(): string {
    return this.actif.id;
  }

  afficher(id: string): void {
    const fond = this.fonds.find((f) => f.id === id);
    if (!fond || fond === this.actif) return;
    this.carte.removeLayer(this.actif.couche);
    fond.couche.addTo(this.carte);
    this.actif = fond;
  }
}

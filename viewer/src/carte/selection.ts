// Parcelle sélectionnée (surlignée) et marqueur de l'adresse recherchée
import * as L from "leaflet";
import type { Geometry } from "geojson";
import { PLANS } from "./carte";

const COULEUR_SELECTION = "#ffbf00";

export class Selection {
  private readonly parcelle: L.GeoJSON;
  private marqueur: L.Marker | null = null;

  constructor(private readonly carte: L.Map) {
    this.parcelle = L.geoJSON(undefined, {
      pane: PLANS.selection, interactive: false,
      style: { color: COULEUR_SELECTION, weight: 4, fillColor: COULEUR_SELECTION, fillOpacity: 0.18 },
    }).addTo(carte);
  }

  afficherParcelle(geometrie: Geometry, zoomer: boolean): void {
    this.parcelle.clearLayers().addData(geometrie);
    if (zoomer) this.carte.fitBounds(this.parcelle.getBounds(), { maxZoom: 18, padding: [30, 30] });
  }

  effacerParcelle(): void {
    this.parcelle.clearLayers();
  }

  placerMarqueur(position: L.LatLng): void {
    this.marqueur?.remove();
    this.marqueur = L.marker(position, {
      icon: L.divIcon({ className: "marqueur-adresse", iconSize: [14, 14] }),
      interactive: false,
      pane: PLANS.selection,
    }).addTo(this.carte);
  }
}

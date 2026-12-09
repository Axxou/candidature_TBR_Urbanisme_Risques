// Création de la carte Leaflet et de ses plans d'affichage (panes)
import * as L from "leaflet";
import { CONFIG } from "../config";

/** Plans d'affichage, du dessous vers le dessus */
export const PLANS = {
  wms: "wms",              // couches WMS tuilées
  wmsHaut: "wms-haut",     // limites communales (image unique, au-dessus du zonage)
  masque: "masque",        // assombrissement hors périmètre et contour
  selection: "selection",  // parcelle sélectionnée, marqueur d'adresse
} as const;

const Z_INDEX: Record<string, number> = {
  [PLANS.wms]: 350,
  [PLANS.wmsHaut]: 360,
  [PLANS.masque]: 420,
  [PLANS.selection]: 450,
};

export function creerCarte(conteneur: HTMLElement): L.Map {
  const carte = L.map(conteneur, { minZoom: 9, maxZoom: 20, zoomSnap: 0.5 })
    .setView([CONFIG.centre.lat, CONFIG.centre.lon], 12);
  carte.attributionControl.setPrefix(false);
  L.control.scale({ imperial: false }).addTo(carte);

  for (const [plan, zIndex] of Object.entries(Z_INDEX)) {
    carte.createPane(plan).style.zIndex = String(zIndex);
  }
  return carte;
}

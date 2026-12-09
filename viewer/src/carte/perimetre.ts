// Masque autour du périmètre des 6 communes, et contour
import * as L from "leaflet";
import type { Position } from "geojson";
import type { Perimetre } from "../types/api";
import { PLANS } from "./carte";

const COULEUR_MASQUE = "#123f49";
const COULEUR_CONTOUR = "#156b7b";

/** Dessine le masque et le contour ; renvoie l'emprise du périmètre. */
export function dessinerPerimetre(carte: L.Map, perimetre: Perimetre): L.LatLngBounds {
  const union = perimetre.union;
  const polygones = union.type === "Polygon" ? [union.coordinates] : union.coordinates;
  const versLatLng = ([lon, lat]: Position): L.LatLngTuple => [lat ?? 0, lon ?? 0];
  const anneauxExterieurs = polygones.map((p) => (p[0] ?? []).map(versLatLng));

  // Le monde entier, troué par les communes
  const monde: L.LatLngTuple[] = [[-89, -179.9], [-89, 179.9], [89, 179.9], [89, -179.9]];
  L.polygon([monde, ...anneauxExterieurs], {
    pane: PLANS.masque, stroke: false, fillColor: COULEUR_MASQUE, fillOpacity: 0.32, interactive: false,
  }).addTo(carte);

  const contour = L.geoJSON(union, {
    pane: PLANS.masque, interactive: false,
    style: { color: COULEUR_CONTOUR, weight: 3, fill: false },
  }).addTo(carte);
  return contour.getBounds();
}

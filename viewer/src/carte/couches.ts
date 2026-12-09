// Couches WMS publiées par GeoServer (espace de travail « poc »)
import * as L from "leaflet";
import { CONFIG } from "../config";
import { PLANS } from "./carte";
import { WmsImageUnique } from "./wms-image-unique";

export interface DefinitionCouche {
  /** Nom de la couche dans GeoServer, sans l'espace de travail */
  id: string;
  titre: string;
  detail: string;
  /** Affichée au démarrage */
  actif: boolean;
  opacite: number;
  /** Demandée en une seule image (voir WmsImageUnique) */
  imageUnique?: boolean;
}

/** Ordre de superposition : de la couche du dessous à celle du dessus */
export const DEFINITIONS_COUCHES: readonly DefinitionCouche[] = [
  { id: "zone_urba", titre: "Zonage des PLU", detail: "Zones U, AU, A, N", actif: true, opacite: 0.5 },
  { id: "zone_ppr", titre: "Zonages réglementaires des PPR", detail: "Zones rouges et bleues", actif: false, opacite: 0.65 },
  { id: "sup_assiette", titre: "Servitudes d'utilité publique", detail: "Patrimoine, risques, réseaux, transports", actif: false, opacite: 0.85 },
  { id: "parcelle", titre: "Parcelles cadastrales", detail: "Visibles en zoomant (échelle 1/20 000)", actif: true, opacite: 1 },
  { id: "commune", titre: "Limites communales", detail: "Les 6 communes du périmètre", actif: true, opacite: 1, imageUnique: true },
];

const SOURCES = "Données : cadastre Etalab, Géoportail de l'urbanisme, Géorisques, DDT 26 et 07";

type CoucheOpacifiable = L.Layer & { setOpacity(opacite: number): unknown };

export interface Couche extends DefinitionCouche {
  couche: CoucheOpacifiable;
}

function creerCouche(def: DefinitionCouche, rang: number): CoucheOpacifiable {
  const nom = `poc:${def.id}`;
  if (def.imageUnique) {
    return new WmsImageUnique(CONFIG.wmsUrl, { layers: nom },
      { opacity: def.opacite, pane: PLANS.wmsHaut, attribution: SOURCES });
  }
  return L.tileLayer.wms(CONFIG.wmsUrl, {
    layers: nom, format: "image/png", transparent: true, version: "1.1.1",
    tileSize: 512, opacity: def.opacite, pane: PLANS.wms, zIndex: rang + 1, attribution: SOURCES,
  });
}

export class GestionCouches {
  readonly couches: readonly Couche[];

  constructor(private readonly carte: L.Map, definitions = DEFINITIONS_COUCHES) {
    this.couches = definitions.map((def, rang) => ({ ...def, couche: creerCouche(def, rang) }));
    for (const c of this.couches) if (c.actif) c.couche.addTo(carte);
  }

  afficher(id: string, visible: boolean): void {
    const c = this.trouver(id);
    if (visible) c.couche.addTo(this.carte);
    else this.carte.removeLayer(c.couche);
  }

  regler(id: string, opacite: number): void {
    this.trouver(id).couche.setOpacity(opacite);
  }

  private trouver(id: string): Couche {
    const c = this.couches.find((x) => x.id === id);
    if (!c) throw new Error(`Couche inconnue : ${id}`);
    return c;
  }
}

/** Légende générée par GeoServer à partir du style SLD */
export function urlLegende(id: string): string {
  const params = new URLSearchParams({
    service: "WMS", version: "1.1.1", request: "GetLegendGraphic", format: "image/png",
    layer: `poc:${id}`, legend_options: "fontAntiAliasing:true;fontSize:11;forceLabels:on",
  });
  return `${CONFIG.wmsUrl}?${params}`;
}

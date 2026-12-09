// Couche WMS demandée en une seule image à chaque déplacement de la carte.
// En tuiles, GeoServer répète l'étiquette d'un grand polygone (nom de commune)
// dans chaque tuile ; une image unique ne l'affiche qu'une fois.
import * as L from "leaflet";

export interface OptionsWmsImageUnique extends L.LayerOptions {
  opacity: number;
}

export class WmsImageUnique extends L.Layer {
  declare options: OptionsWmsImageUnique;

  private carte: L.Map | null = null;
  /** Image affichée */
  private image: L.ImageOverlay | null = null;
  /** Image en cours de chargement : remplace la précédente une fois chargée (pas de clignotement) */
  private suivante: L.ImageOverlay | null = null;

  constructor(
    private readonly url: string,
    private readonly params: Record<string, string>,
    options: OptionsWmsImageUnique,
  ) {
    super(options);
    L.setOptions(this, options);
  }

  override onAdd(carte: L.Map): this {
    this.carte = carte;
    this.actualiser();
    return this;
  }

  override onRemove(carte: L.Map): this {
    for (const img of [this.image, this.suivante]) if (img) carte.removeLayer(img);
    this.image = this.suivante = null;
    this.carte = null;
    return this;
  }

  /** Événements branchés par Leaflet à l'ajout de la couche et retirés à son retrait */
  override getEvents(): Record<string, L.LeafletEventHandlerFn> {
    return { moveend: () => this.actualiser() };
  }

  setOpacity(opacite: number): this {
    this.options.opacity = opacite;
    for (const img of [this.image, this.suivante]) img?.setOpacity(opacite);
    return this;
  }

  private urlGetMap(limites: L.LatLngBounds, taille: L.Point): string {
    const so = L.CRS.EPSG3857.project(limites.getSouthWest());
    const ne = L.CRS.EPSG3857.project(limites.getNorthEast());
    return this.url + L.Util.getParamString({
      ...this.params,
      service: "WMS", request: "GetMap", version: "1.1.1", styles: "",
      format: "image/png", transparent: true, srs: "EPSG:3857",
      bbox: [so.x, so.y, ne.x, ne.y].join(","), width: taille.x, height: taille.y,
    });
  }

  private actualiser(): void {
    const carte = this.carte;
    if (!carte) return;
    const limites = carte.getBounds();
    const img = L.imageOverlay(this.urlGetMap(limites, carte.getSize()), limites, {
      opacity: this.options.opacity,
      pane: this.options.pane,
      interactive: false,
    });
    if (this.suivante) carte.removeLayer(this.suivante);
    this.suivante = img;
    img.once("load", () => {
      if (this.suivante !== img) return;
      if (this.image) carte.removeLayer(this.image);
      this.image = img;
      this.suivante = null;
    });
    img.addTo(carte);
  }
}

// Diagramme interactif sans dépendance : cartes HTML déplaçables, liens SVG recalculés en direct.
//   - glisser une carte : la déplace (flèches du clavier aussi, Maj pour aller plus vite) ;
//   - glisser le fond : déplace la vue ; Ctrl + molette ou pincement : zoom ;
//   - cliquer une carte : la sélectionne et met en évidence ses liens.
// Les positions déplacées sont mémorisées dans le navigateur (localStorage), par vue.
import { echapper } from "../../utils/html";
import { icone } from "../ameliorations/icones";
import { COULOIRS, LARGEUR_COULOIR, type Architecture, type Noeud } from "./architecture";

const SEUIL_GLISSER = 4;
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 2;
const MARGE = 24;
/** Dossier des logos des cartes (viewer/public/logos/, copié tel quel dans le site) */
const DOSSIER_LOGOS = `${import.meta.env.BASE_URL}logos/`;

interface Point { x: number; y: number }

type Geste =
  | { type: "noeud"; id: string; depart: Point; origine: Point; bouge: boolean }
  | { type: "vue"; depart: Point; origine: Point; bouge: boolean };

export class Diagramme {
  private readonly plan: HTMLElement;
  private readonly svg: SVGSVGElement;
  private positions = new Map<string, Point>();
  private zoom = 1;
  private decalage: Point = { x: 0, y: 0 };
  private geste: Geste | null = null;
  private selection: string | null = null;
  private ajuste = false;
  private archi: Architecture = { noeuds: [], liens: [] };
  private cleStockage = "";

  constructor(private readonly racine: HTMLElement, private readonly surSelection: (n: Noeud | null) => void) {
    racine.classList.add("diagramme");
    racine.innerHTML = `<div class="diagramme-plan"></div>`;
    this.plan = racine.querySelector<HTMLElement>(".diagramme-plan")!;
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");

    racine.addEventListener("pointerdown", (e) => this.debutGeste(e));
    racine.addEventListener("pointermove", (e) => this.suiteGeste(e));
    racine.addEventListener("pointerup", (e) => this.finGeste(e));
    racine.addEventListener("pointercancel", () => { this.geste = null; });
    racine.addEventListener("wheel", (e) => this.molette(e), { passive: false });
    racine.addEventListener("keydown", (e) => this.clavier(e));

    // La page est masquée au chargement : on attend d'avoir une taille pour cadrer et tracer les liens
    new ResizeObserver(() => {
      if (!this.racine.clientWidth) return;
      if (!this.ajuste) this.ajuster();
      this.tracerLiens();
    }).observe(racine);
  }

  /** Affiche une architecture ; cle sert à mémoriser les positions déplacées */
  afficher(archi: Architecture, cle: string): void {
    this.archi = archi;
    this.cleStockage = `schema-positions-${cle}`;
    this.selection = null;
    this.surSelection(null);
    this.positions = new Map(archi.noeuds.map((n) => [n.id, { x: n.x, y: n.y }]));
    for (const [id, p] of Object.entries(this.lirePositions())) {
      if (this.positions.has(id)) this.positions.set(id, p);
    }

    const hauteur = Math.max(...archi.noeuds.map((n) => n.y)) + 160;
    this.plan.innerHTML = `
      ${COULOIRS.map((c, i) => `
        <div class="couloir" style="left:${i * LARGEUR_COULOIR}px;width:${LARGEUR_COULOIR - 8}px;height:${hauteur}px">
          <span class="couloir-titre">${icone(c.icone)}${echapper(c.titre)}</span>
        </div>`).join("")}
      ${archi.noeuds.map((n) => `
        <div class="noeud${n.nouveau ? " nouveau" : ""}${n.limite ? " limite" : ""}${n.logo ? " avec-logo" : ""}" data-id="${n.id}"
             tabindex="0" role="button" aria-label="${echapper(`${n.titre}, ${n.sousTitre}`)}">
          ${n.limite ? `<span class="noeud-marque limite" title="${echapper(n.limite)}">!</span>` : ""}
          ${n.nouveau ? `<span class="noeud-marque nouveau" title="Absent du POC">+</span>` : ""}
          ${n.logo ? `<img class="noeud-logo" src="${DOSSIER_LOGOS}${encodeURIComponent(n.logo)}" alt="" draggable="false">` : ""}
          <span class="noeud-texte"><b>${echapper(n.titre)}</b><small>${echapper(n.sousTitre)}</small></span>
        </div>`).join("")}`;
    // Image absente ou illisible : la carte reprend sa forme sans logo
    for (const img of this.plan.querySelectorAll<HTMLImageElement>(".noeud-logo")) {
      img.addEventListener("error", () => {
        img.closest(".noeud")?.classList.remove("avec-logo");
        img.remove();
        this.tracerLiens();
      }, { once: true });
      img.addEventListener("load", () => this.tracerLiens(), { once: true });
    }
    this.svg.setAttribute("class", "diagramme-liens");
    this.svg.innerHTML = `<defs>
      <marker id="schema-fleche" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" class="pointe"/></marker>
      <marker id="schema-fleche-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M0 0L10 5L0 10z" class="pointe active"/></marker></defs><g></g>`;
    // Ordre d'empilement : couloirs, puis liens, puis cartes
    this.plan.insertBefore(this.svg, this.plan.querySelector(".noeud"));

    this.placerNoeuds();
    if (this.racine.clientWidth) this.ajuster();
    this.tracerLiens();
  }

  /** Cadre tout le schéma dans la zone visible */
  ajuster(): void {
    const l = this.racine.clientWidth;
    const h = this.racine.clientHeight;
    if (!l || !h) return;
    const largeur = COULOIRS.length * LARGEUR_COULOIR;
    const hauteur = Math.max(...[...this.positions.values()].map((p) => p.y)) + 140;
    this.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.min((l - 2 * MARGE) / largeur, (h - 2 * MARGE) / hauteur)));
    this.decalage = { x: (l - largeur * this.zoom) / 2, y: (h - hauteur * this.zoom) / 2 };
    this.ajuste = true;
    this.appliquerVue();
  }

  zoomer(facteur: number): void {
    this.zoomAutour(facteur, { x: this.racine.clientWidth / 2, y: this.racine.clientHeight / 2 });
  }

  /** Revient à la disposition d'origine */
  reinitialiser(): void {
    localStorage.removeItem(this.cleStockage);
    this.positions = new Map(this.archi.noeuds.map((n) => [n.id, { x: n.x, y: n.y }]));
    this.placerNoeuds();
    this.ajuster();
    this.tracerLiens();
  }

  selectionner(id: string | null): void {
    this.selection = id;
    const voisins = new Set<string>();
    for (const l of this.archi.liens) {
      if (l.de === id) voisins.add(l.vers);
      if (l.vers === id) voisins.add(l.de);
    }
    for (const el of this.plan.querySelectorAll<HTMLElement>(".noeud")) {
      const nid = el.dataset.id ?? "";
      el.classList.toggle("actif", nid === id);
      el.classList.toggle("voisin", voisins.has(nid));
      el.classList.toggle("estompe", id !== null && nid !== id && !voisins.has(nid));
    }
    this.tracerLiens();
    this.surSelection(this.archi.noeuds.find((n) => n.id === id) ?? null);
  }

  // ------------------------------------------------------------------ rendu

  private placerNoeuds(): void {
    for (const el of this.plan.querySelectorAll<HTMLElement>(".noeud")) {
      const p = this.positions.get(el.dataset.id ?? "");
      if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    }
  }

  private appliquerVue(): void {
    this.plan.style.transform = `translate(${this.decalage.x}px, ${this.decalage.y}px) scale(${this.zoom})`;
    this.racine.style.setProperty("--zoom", String(this.zoom));
  }

  /** Rectangle d'un nœud dans le plan (sa taille ne dépend pas du zoom) */
  private rect(id: string): { x: number; y: number; l: number; h: number } | null {
    const el = this.plan.querySelector<HTMLElement>(`.noeud[data-id="${id}"]`);
    const p = this.positions.get(id);
    return el && p ? { x: p.x, y: p.y, l: el.offsetWidth, h: el.offsetHeight } : null;
  }

  private tracerLiens(): void {
    const groupe = this.svg.querySelector("g");
    if (!groupe) return;
    groupe.innerHTML = this.archi.liens.map((lien) => {
      const a = this.rect(lien.de);
      const b = this.rect(lien.vers);
      if (!a || !b || !a.l) return "";
      const ca = { x: a.x + a.l / 2, y: a.y + a.h / 2 };
      const cb = { x: b.x + b.l / 2, y: b.y + b.h / 2 };
      const dx = cb.x - ca.x;
      const dy = cb.y - ca.y;
      let p0: Point, p3: Point, c1: Point, c2: Point;
      if (Math.abs(dx) > Math.abs(dy) * 0.6) {
        // Liaison horizontale : d'un bord latéral à l'autre
        const s = Math.sign(dx) || 1;
        p0 = { x: ca.x + (s * a.l) / 2, y: ca.y };
        p3 = { x: cb.x - (s * b.l) / 2, y: cb.y };
        const o = Math.max(40, Math.abs(p3.x - p0.x) / 2);
        c1 = { x: p0.x + s * o, y: p0.y };
        c2 = { x: p3.x - s * o, y: p3.y };
      } else {
        // Liaison verticale : du bas vers le haut (ou l'inverse)
        const s = Math.sign(dy) || 1;
        p0 = { x: ca.x, y: ca.y + (s * a.h) / 2 };
        p3 = { x: cb.x, y: cb.y - (s * b.h) / 2 };
        const o = Math.max(30, Math.abs(p3.y - p0.y) / 2);
        c1 = { x: p0.x, y: p0.y + s * o };
        c2 = { x: p3.x, y: p3.y - s * o };
      }
      const actif = this.selection !== null && (lien.de === this.selection || lien.vers === this.selection);
      const estompe = this.selection !== null && !actif;
      const classes = ["lien", lien.secondaire ? "secondaire" : "", actif ? "actif" : "", estompe ? "estompe" : ""].join(" ");
      const d = `M${p0.x} ${p0.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${p3.x} ${p3.y}`;
      // Milieu de la courbe de Bézier (t = 0,5) pour l'étiquette
      const m = { x: (p0.x + 3 * c1.x + 3 * c2.x + p3.x) / 8, y: (p0.y + 3 * c1.y + 3 * c2.y + p3.y) / 8 };
      return `<g class="${classes}">
        <path d="${d}" marker-end="url(#schema-fleche${actif ? "-active" : ""})"/>
        ${lien.libelle ? `<text x="${m.x}" y="${m.y}" dy="-5">${echapper(lien.libelle)}</text>` : ""}</g>`;
    }).join("");
  }

  // ------------------------------------------------------------------ interactions

  private pointPlan(e: PointerEvent | WheelEvent): Point {
    const r = this.racine.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private debutGeste(e: PointerEvent): void {
    if (e.button !== 0 || (e.target as Element).closest(".diagramme-outils")) return;
    const el = (e.target as Element).closest<HTMLElement>(".noeud");
    const depart = { x: e.clientX, y: e.clientY };
    if (el?.dataset.id) {
      const p = this.positions.get(el.dataset.id);
      if (!p) return;
      this.geste = { type: "noeud", id: el.dataset.id, depart, origine: { ...p }, bouge: false };
      el.classList.add("saisi");
    } else {
      this.geste = { type: "vue", depart, origine: { ...this.decalage }, bouge: false };
      this.racine.classList.add("deplacement");
    }
    this.racine.setPointerCapture(e.pointerId);
  }

  private suiteGeste(e: PointerEvent): void {
    const g = this.geste;
    if (!g) return;
    const dx = e.clientX - g.depart.x;
    const dy = e.clientY - g.depart.y;
    if (!g.bouge && Math.hypot(dx, dy) < SEUIL_GLISSER) return;
    g.bouge = true;
    if (g.type === "noeud") {
      this.positions.set(g.id, { x: g.origine.x + dx / this.zoom, y: g.origine.y + dy / this.zoom });
      this.placerNoeuds();
      this.tracerLiens();
    } else {
      this.decalage = { x: g.origine.x + dx, y: g.origine.y + dy };
      this.appliquerVue();
    }
  }

  private finGeste(e: PointerEvent): void {
    const g = this.geste;
    this.geste = null;
    this.racine.classList.remove("deplacement");
    this.plan.querySelector(".noeud.saisi")?.classList.remove("saisi");
    if (this.racine.hasPointerCapture(e.pointerId)) this.racine.releasePointerCapture(e.pointerId);
    if (!g) return;
    if (g.type === "noeud") {
      if (g.bouge) this.enregistrerPositions();
      else this.selectionner(this.selection === g.id ? null : g.id);
    } else if (!g.bouge) {
      this.selectionner(null);
    }
  }

  private molette(e: WheelEvent): void {
    // Sans Ctrl, la molette fait défiler la page ; le pincement d'un pavé tactile envoie ctrlKey
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.zoomAutour(Math.exp(-e.deltaY * 0.0015), this.pointPlan(e));
  }

  private zoomAutour(facteur: number, p: Point): void {
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, this.zoom * facteur));
    const k = z / this.zoom;
    this.decalage = { x: p.x - (p.x - this.decalage.x) * k, y: p.y - (p.y - this.decalage.y) * k };
    this.zoom = z;
    this.appliquerVue();
  }

  private clavier(e: KeyboardEvent): void {
    const el = (e.target as Element).closest<HTMLElement>(".noeud");
    if (e.key === "Escape") { this.selectionner(null); return; }
    if (!el?.dataset.id) return;
    const id = el.dataset.id;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      this.selectionner(this.selection === id ? null : id);
      return;
    }
    const pas = e.shiftKey ? 40 : 10;
    const depl: Record<string, Point> = {
      ArrowLeft: { x: -pas, y: 0 }, ArrowRight: { x: pas, y: 0 }, ArrowUp: { x: 0, y: -pas }, ArrowDown: { x: 0, y: pas },
    };
    const d = depl[e.key];
    const p = this.positions.get(id);
    if (!d || !p) return;
    e.preventDefault();
    this.positions.set(id, { x: p.x + d.x, y: p.y + d.y });
    this.placerNoeuds();
    this.tracerLiens();
    this.enregistrerPositions();
  }

  // ------------------------------------------------------------------ mémorisation

  private lirePositions(): Record<string, Point> {
    try {
      return JSON.parse(localStorage.getItem(this.cleStockage) ?? "{}") as Record<string, Point>;
    } catch {
      return {};
    }
  }

  private enregistrerPositions(): void {
    try {
      localStorage.setItem(this.cleStockage, JSON.stringify(Object.fromEntries(this.positions)));
    } catch {
      // Stockage indisponible (navigation privée stricte) : les positions ne sont simplement pas gardées
    }
  }
}

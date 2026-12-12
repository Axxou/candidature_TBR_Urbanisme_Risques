// Page « Schéma » : architecture interactive, aujourd'hui (POC) ou cible (grand territoire).
import { echapper } from "../../utils/html";
import { icone } from "../ameliorations/icones";
import { AUJOURDHUI, CIBLE, COULOIRS, type Architecture, type Noeud } from "./architecture";
import { Diagramme } from "./diagramme";

type NomVue = "aujourdhui" | "cible";

const VUES: Record<NomVue, { libelle: string; archi: Architecture; aide: string }> = {
  aujourdhui: {
    libelle: "Aujourd'hui (POC)", archi: AUJOURDHUI,
    aide: "L'architecture du POC sur 6 communes. Les éléments marqués ! ont une limite pour passer à l'échelle.",
  },
  cible: {
    libelle: "Cible (grand territoire)", archi: CIBLE,
    aide: "L'architecture visée pour un département, une région ou la France. Les éléments marqués + n'existent pas dans le POC.",
  },
};

export class VueSchema {
  private vue: NomVue = "aujourdhui";
  private diagramme!: Diagramme;

  constructor(private readonly racine: HTMLElement) {}

  construire(): void {
    this.racine.innerHTML = `
      <p class="intro-catalogue" id="schema-aide"></p>
      <div class="schema-barre">
        <div class="bascule" role="group" aria-label="Architecture affichée">
          ${(Object.keys(VUES) as NomVue[]).map((v) => `
            <button type="button" data-vue="${v}" aria-pressed="${v === this.vue}">${VUES[v].libelle}</button>`).join("")}
        </div>
        <div class="diagramme-outils" role="group" aria-label="Affichage du schéma">
          <button type="button" data-action="moins" title="Zoom arrière" aria-label="Zoom arrière">−</button>
          <button type="button" data-action="plus" title="Zoom avant" aria-label="Zoom avant">+</button>
          <button type="button" data-action="ajuster">Ajuster</button>
          <button type="button" data-action="reinitialiser" title="Remettre les éléments à leur place d'origine">Réinitialiser</button>
        </div>
      </div>
      <div class="schema-corps">
        <div id="schema-diagramme" aria-label="Schéma d'architecture interactif"></div>
        <aside class="schema-detail" id="schema-detail" aria-live="polite"></aside>
      </div>
      <ul class="legende schema-legende">
        <li><span class="trait" aria-hidden="true"></span>Flux principal</li>
        <li><span class="trait secondaire" aria-hidden="true"></span>Flux secondaire</li>
        <li><span class="noeud-marque limite statique" aria-hidden="true">!</span>Limite pour passer à l'échelle</li>
        <li><span class="noeud-marque nouveau statique" aria-hidden="true">+</span>Nouvel élément</li>
        <li class="astuce">Glisser un élément pour le déplacer · glisser le fond pour se déplacer · Ctrl + molette pour zoomer</li>
      </ul>`;

    this.diagramme = new Diagramme(this.racine.querySelector<HTMLElement>("#schema-diagramme")!, (n) => this.detail(n));

    this.racine.addEventListener("click", (e) => {
      const cible = e.target as Element;
      const bouton = cible.closest<HTMLElement>("[data-vue]");
      if (bouton) this.afficher(bouton.dataset.vue as NomVue);
      const lien = cible.closest<HTMLElement>("[data-aller]");
      if (lien?.dataset.aller) this.diagramme.selectionner(lien.dataset.aller);
      switch (cible.closest<HTMLElement>("[data-action]")?.dataset.action) {
        case "plus": this.diagramme.zoomer(1.25); break;
        case "moins": this.diagramme.zoomer(0.8); break;
        case "ajuster": this.diagramme.ajuster(); break;
        case "reinitialiser": this.diagramme.reinitialiser(); break;
      }
    });

    this.afficher(this.vue);
  }

  private afficher(vue: NomVue): void {
    this.vue = vue;
    for (const b of this.racine.querySelectorAll<HTMLElement>("[data-vue]")) {
      b.setAttribute("aria-pressed", String(b.dataset.vue === vue));
    }
    this.racine.querySelector("#schema-aide")!.textContent = VUES[vue].aide;
    this.diagramme.afficher(VUES[vue].archi, vue);
  }

  /** Panneau latéral : description de l'élément choisi et de ses liens */
  private detail(n: Noeud | null): void {
    const panneau = this.racine.querySelector<HTMLElement>("#schema-detail");
    if (!panneau) return;
    if (!n) {
      panneau.innerHTML = `<p class="schema-detail-vide">Cliquer sur un élément pour voir son rôle et ses liens.</p>`;
      return;
    }
    const archi = VUES[this.vue].archi;
    const nom = (id: string) => archi.noeuds.find((x) => x.id === id)?.titre ?? id;
    const entrants = archi.liens.filter((l) => l.vers === n.id);
    const sortants = archi.liens.filter((l) => l.de === n.id);
    const couloir = COULOIRS.find((c) => c.id === n.couloir);
    const liste = (titre: string, liens: typeof entrants, cle: "de" | "vers") => liens.length ? `
      <h4>${titre}</h4>
      <ul>${liens.map((l) => `<li><button type="button" data-aller="${l[cle]}">${echapper(nom(l[cle]))}</button>
        ${l.libelle ? `<small>${echapper(l.libelle)}</small>` : ""}</li>`).join("")}</ul>` : "";

    panneau.innerHTML = `
      ${couloir ? `<span class="schema-detail-couloir">${icone(couloir.icone)}${echapper(couloir.titre)}</span>` : ""}
      <h3>${echapper(n.titre)}</h3>
      <p class="schema-detail-sous">${echapper(n.sousTitre)}</p>
      <p>${echapper(n.description)}</p>
      ${n.limite ? `<p class="item-nuance">${echapper(n.limite)}</p>` : ""}
      ${n.nouveau ? `<p class="schema-detail-nouveau">Nouvel élément, absent du POC</p>` : ""}
      ${liste("Reçoit de", entrants, "de")}
      ${liste("Alimente", sortants, "vers")}`;
  }
}

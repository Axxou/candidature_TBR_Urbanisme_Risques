// Page « Coquilles / Erreurs » : graphiques de synthèse puis catalogue des défauts, filtrable par gravité.
import { echapper } from "../../utils/html";
import { barreRepartition, installerFiltre, matrice } from "../graphiques";
import { CATALOGUE, COUCHES, GRAVITES, type Couche, type Defaut, type Gravite } from "./catalogue";

const ORDRE: Gravite[] = ["bloquant", "avertissement", "corrige", "ecarte", "rapport"];

/** Devenir d'un défaut selon sa gravité, pour le schéma de traitement */
const DEVENIR: { gravites: Gravite[]; symbole: string; titre: string; issue: string; classe: string }[] = [
  { gravites: ["corrige"], symbole: "✓", titre: "Corrigé automatiquement", issue: "Donnée intégrée", classe: "ok" },
  { gravites: ["ecarte"], symbole: "✕", titre: "Écarté", issue: "Objet non intégré", classe: "neutre" },
  { gravites: ["avertissement"], symbole: "!", titre: "Anomalie : avertissement", issue: "Signalé dans la fiche parcelle", classe: "attention" },
  { gravites: ["bloquant"], symbole: "!!", titre: "Anomalie : bloquant", issue: "Fiche fausse ou incomplète : à corriger", classe: "danger" },
  { gravites: ["rapport"], symbole: "≡", titre: "Compté au rapport", issue: "Rapport d'intégration", classe: "neutre" },
];

function carte(d: Defaut): string {
  const g = GRAVITES[d.gravite];
  return `
    <li class="item-catalogue ${g.classe}" data-filtre="${d.gravite}">
      <div class="item-haut">
        <span class="etiquette ${g.classe}">${g.libelle}</span>
        ${d.controle ? `<code class="code" title="Code dans controle.anomalie">${echapper(d.controle)}</code>` : ""}
      </div>
      <h4>${echapper(d.titre)}</h4>
      <ul class="item-couches" aria-label="Couches concernées">
        ${d.couches.map((c) => `<li class="couche-${c}">${echapper(COUCHES[c])}</li>`).join("")}</ul>
      <dl>
        <dt>Concerne</dt><dd>${echapper(d.donnees)}</dd>
        <dt>Traitement</dt><dd>${echapper(d.traitement)}</dd>
      </dl>
      ${d.nuance ? `<p class="item-nuance">${echapper(d.nuance)}</p>` : ""}
    </li>`;
}

export class VueErreurs {
  constructor(private readonly racine: HTMLElement) {}

  construire(): void {
    const tous = CATALOGUE.flatMap((c) => c.defauts);
    const compte = (g: Gravite) => tous.filter((d) => d.gravite === g).length;
    const parCouche = (c: string, g: string) =>
      tous.filter((d) => d.gravite === g && d.couches.includes(c as Couche)).length;

    this.racine.innerHTML = `
      <p class="intro-catalogue">Les données sources (cadastre Etalab, Géoportail de l'urbanisme, Géorisques, DDT)
        comportent des défauts. À chaque intégration, l'ETL les corrige quand c'est possible, écarte les objets
        inexploitables et enregistre les autres en anomalies, affichées dans la fiche des parcelles concernées.
        Les graphiques comptent des <em>types</em> de défauts, pas des occurrences.</p>

      <div class="tableau-bord">
        <section class="panneau-graphique large">
          <h3>Ce que devient un défaut</h3>
          <div class="flux-defaut">
            <div class="flux-etape"><b>Donnée reçue</b><span>Cadastre, GPU, Géorisques, DDT</span></div>
            <span class="flux-fleche" aria-hidden="true">→</span>
            <div class="flux-etape accent"><b>Contrôles de l'ETL</b><span>${tous.length} types de défauts recherchés</span></div>
            <span class="flux-fleche" aria-hidden="true">→</span>
            <ul class="flux-issues">
              ${DEVENIR.map((d) => {
                const n = d.gravites.reduce((s, g) => s + compte(g), 0);
                return `<li><button type="button" class="flux-issue ${d.classe}" data-choix="${d.gravites[0]}">
                  <span class="flux-symbole" aria-hidden="true">${d.symbole}</span>
                  <span class="flux-texte"><b>${d.titre}</b><small>${d.issue}</small></span>
                  <span class="flux-nombre">${n}</span></button></li>`;
              }).join("")}
            </ul>
          </div>
        </section>

        <section class="panneau-graphique">
          <h3>Répartition par gravité</h3>
          ${barreRepartition(ORDRE.map((g) => ({
            cle: g, libelle: GRAVITES[g].libelle, valeur: compte(g), classe: GRAVITES[g].classe,
          })), "types de défauts")}
        </section>

        <section class="panneau-graphique">
          <h3>Couches touchées</h3>
          ${matrice(
            (Object.keys(COUCHES) as Couche[]).map((c) => ({ cle: c, libelle: COUCHES[c] })),
            ORDRE.map((g) => ({ cle: g, libelle: GRAVITES[g].libelle, classe: GRAVITES[g].classe })),
            parCouche, "Couche", "types de défauts")}
          <p class="note-graphique">Un défaut peut toucher plusieurs couches.</p>
        </section>
      </div>

      <div class="filtres-catalogue" role="group" aria-label="Filtrer par gravité">
        <button type="button" class="filtre-tuile tous" data-choix="">
          <strong>${tous.length}</strong><span>Tous les défauts</span></button>
        ${ORDRE.map((g) => `
          <button type="button" class="filtre-tuile ${GRAVITES[g].classe}" data-choix="${g}"
                  title="${echapper(GRAVITES[g].description)}">
            <strong>${compte(g)}</strong><span>${GRAVITES[g].libelle}</span></button>`).join("")}
      </div>

      ${CATALOGUE.map((c) => `
        <section class="categorie-catalogue" aria-labelledby="cat-${c.id}">
          <header>
            <span class="categorie-icone" aria-hidden="true">${c.icone}</span>
            <div>
              <h3 id="cat-${c.id}">${echapper(c.titre)} <span class="categorie-nombre">${c.defauts.length}</span></h3>
              <p>${echapper(c.description)}</p>
            </div>
          </header>
          <ul class="grille-items">${c.defauts.map(carte).join("")}</ul>
        </section>`).join("")}`;

    installerFiltre(this.racine);
  }
}

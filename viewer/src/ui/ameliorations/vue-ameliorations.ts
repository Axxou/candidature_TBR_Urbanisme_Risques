// Page « Amélioration » : graphiques (changement d'échelle, architecture, feuille de route)
// puis pistes détaillées, filtrables par priorité.
import { echapper } from "../../utils/html";
import { installerFiltre, matrice, montrerCarte } from "../graphiques";
import { icone } from "./icones";
import { ECHELLES, ETAPES, PRIORITES, SCHEMA, THEMES, type Priorite, type Proposition, type Theme } from "./propositions";

const ORDRE: Priorite[] = ["indispensable", "recommande", "confort"];

const idCarte = (t: Theme, i: number) => `piste-${t.id}-${i}`;

/** Facteur arrondi à deux chiffres significatifs : 666,7 → « 670 » */
function facteur(n: number): string {
  const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1);
  return (Math.round(n / p) * p).toLocaleString("fr-FR");
}

/** Barres horizontales en échelle logarithmique : de 6 à 35 000 communes */
function grapheEchelle(): string {
  const max = Math.log10(Math.max(...ECHELLES.map((e) => e.communes)));
  const base = ECHELLES[0]?.communes ?? 1;
  const position = (n: number) => (100 * Math.log10(n)) / max;
  const graduations = [10, 100, 1000, 10000].map((g) =>
    `<span class="graduation" style="left:${position(g)}%"><i>${g.toLocaleString("fr-FR")}</i></span>`).join("");
  return `
    <ol class="echelle">
      ${ECHELLES.map((e, i) => `
        <li class="${i === 0 ? "poc" : ""}" title="${echapper(`${e.libelle} : environ ${e.communes.toLocaleString("fr-FR")} communes`)}">
          <span class="echelle-libelle"><b>${echapper(e.libelle)}</b><small>${echapper(e.exemple)}</small></span>
          <span class="echelle-piste">
            ${graduations}
            <span class="echelle-barre" style="width:${Math.max(3, position(e.communes))}%"></span>
            <span class="echelle-valeur">${i === 0 ? "" : "≈ "}${e.communes.toLocaleString("fr-FR")}
              ${i === 0 ? "" : `<em>× ${facteur(e.communes / base)}</em>`}</span>
          </span>
        </li>`).join("")}
    </ol>
    <p class="note-graphique">Nombre de communes (ordres de grandeur), en échelle logarithmique : chaque graduation multiplie par 10.</p>`;
}

/** Chaîne de traitement : chaque maillon, son état actuel, sa cible et le nombre de pistes par priorité */
function grapheSchema(): string {
  return `
    <ol class="schema-chaine">
      ${SCHEMA.map((m) => {
        const theme = THEMES.find((t) => t.id === m.theme);
        const points = theme ? ORDRE.map((p) => {
          const n = theme.propositions.filter((x) => x.priorite === p).length;
          return n ? `<span class="points ${PRIORITES[p].classe}" title="${n} ${PRIORITES[p].libelle.toLowerCase()}">${"●".repeat(n)}</span>` : "";
        }).join("") : "";
        const contenu = `
          <span class="maillon-tete">${icone(m.icone)}<b>${echapper(m.titre)}</b></span>
          <span class="maillon-avant"><small>Aujourd'hui</small>${echapper(m.aujourdhui)}</span>
          <span class="maillon-fleche" aria-hidden="true">↓</span>
          <span class="maillon-apres"><small>Cible</small>${echapper(m.cible)}</span>
          ${points ? `<span class="maillon-points">${points}</span>` : ""}`;
        return `<li>${theme
          ? `<button type="button" class="maillon" data-theme="${theme.id}" title="Voir les pistes « ${echapper(theme.titre)} »">${contenu}</button>`
          : `<div class="maillon externe">${contenu}</div>`}</li>`;
      }).join("")}
    </ol>
    <ul class="legende">
      ${ORDRE.map((p) => `<li><span class="pastille ${PRIORITES[p].classe}" aria-hidden="true"></span>
        Une piste ${PRIORITES[p].libelle.toLowerCase()}</li>`).join("")}
      <li>Cliquer sur un maillon pour voir ses pistes</li>
    </ul>`;
}

/** Feuille de route : une colonne par étape, une pastille par piste (cliquable) */
function grapheFeuilleRoute(): string {
  return `
    <ol class="feuille-route">
      ${ORDRE.map((p, i) => {
        const pistes = THEMES.flatMap((t) => t.propositions.map((x, j) => ({ t, x, id: idCarte(t, j) })))
          .filter(({ x }) => x.priorite === p);
        return `
          <li class="etape ${PRIORITES[p].classe}">
            <header>
              <span class="etape-numero">${i + 1}</span>
              <span><b>${ETAPES[p]}</b><small>${PRIORITES[p].libelle} · ${pistes.length} pistes</small></span>
            </header>
            <ul>
              ${pistes.map(({ t, x, id }) => `
                <li><button type="button" class="piste" data-carte="${id}" title="${echapper(t.titre)}">
                  ${icone(t.id)}<span>${echapper(x.titre)}</span></button></li>`).join("")}
            </ul>
          </li>`;
      }).join("")}
    </ol>`;
}

function carte(t: Theme, p: Proposition, i: number): string {
  const pr = PRIORITES[p.priorite];
  return `
    <li class="item-catalogue ${pr.classe}" id="${idCarte(t, i)}" data-filtre="${p.priorite}">
      <div class="item-haut"><span class="etiquette ${pr.classe}">${pr.libelle}</span></div>
      <h4>${echapper(p.titre)}</h4>
      <div class="avant-apres">
        <p class="avant"><small>Aujourd'hui</small>${echapper(p.constat)}</p>
        <span class="avant-apres-fleche" aria-hidden="true">→</span>
        <p class="apres"><small>Proposition</small>${echapper(p.proposition)}</p>
      </div>
      ${p.outils?.length ? `<ul class="item-outils" aria-label="Outils envisageables">
        ${p.outils.map((o) => `<li>${echapper(o)}</li>`).join("")}</ul>` : ""}
    </li>`;
}

export class VueAmeliorations {
  constructor(private readonly racine: HTMLElement) {}

  construire(): void {
    const toutes = THEMES.flatMap((t) => t.propositions);
    const compte = (p: Priorite) => toutes.filter((x) => x.priorite === p).length;

    this.racine.innerHTML = `
      <p class="intro-catalogue">Ce POC couvre 6 communes avec des services gratuits. Pour passer à un département,
        une région ou la France, voici les limites identifiées et les pistes pour les lever.</p>

      <div class="tableau-bord">
        <section class="panneau-graphique">
          <h3>Le changement d'échelle</h3>
          ${grapheEchelle()}
        </section>

        <section class="panneau-graphique">
          <h3>Pistes par thème et priorité</h3>
          ${matrice(
            THEMES.map((t) => ({ cle: t.id, libelle: t.titre })),
            ORDRE.map((p) => ({ cle: p, libelle: PRIORITES[p].libelle, classe: PRIORITES[p].classe })),
            (l, c) => THEMES.find((t) => t.id === l)?.propositions.filter((x) => x.priorite === c).length ?? 0,
            "Thème", "pistes")}
        </section>

        <section class="panneau-graphique large">
          <h3>La chaîne de traitement : aujourd'hui → cible</h3>
          ${grapheSchema()}
        </section>

        <section class="panneau-graphique large">
          <h3>Feuille de route</h3>
          ${grapheFeuilleRoute()}
        </section>
      </div>

      <div class="filtres-catalogue" role="group" aria-label="Filtrer par priorité">
        <button type="button" class="filtre-tuile tous" data-choix="">
          <strong>${toutes.length}</strong><span>Toutes les pistes</span></button>
        ${ORDRE.map((p) => `
          <button type="button" class="filtre-tuile ${PRIORITES[p].classe}" data-choix="${p}"
                  title="${echapper(PRIORITES[p].description)}">
            <strong>${compte(p)}</strong><span>${PRIORITES[p].libelle}</span></button>`).join("")}
      </div>

      ${THEMES.map((t) => `
        <section class="categorie-catalogue" id="theme-${t.id}" aria-labelledby="titre-theme-${t.id}">
          <header>
            <span class="categorie-icone" aria-hidden="true">${icone(t.id)}</span>
            <div>
              <h3 id="titre-theme-${t.id}">${echapper(t.titre)} <span class="categorie-nombre">${t.propositions.length}</span></h3>
              <p>${echapper(t.description)}</p>
            </div>
          </header>
          <ul class="grille-items">${t.propositions.map((p, i) => carte(t, p, i)).join("")}</ul>
        </section>`).join("")}`;

    const filtrer = installerFiltre(this.racine);

    this.racine.addEventListener("click", (e) => {
      const cible = e.target as Element;
      const piste = cible.closest<HTMLElement>("[data-carte]");
      if (piste?.dataset.carte) montrerCarte(this.racine, piste.dataset.carte, () => filtrer(""));
      const maillon = cible.closest<HTMLElement>("[data-theme]");
      if (maillon) {
        filtrer("");
        this.racine.querySelector(`#theme-${maillon.dataset.theme}`)?.scrollIntoView({ behavior: "smooth" });
      }
    });
  }
}

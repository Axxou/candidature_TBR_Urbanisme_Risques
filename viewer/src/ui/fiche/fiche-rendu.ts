// Gabarits HTML de la fiche parcelle : fonctions pures (données → HTML échappé)
import type {
  Anomalie, FicheParcelle, Intersection, ObjetUrba, Risques, Servitude, Source, Urbanisme,
} from "../../types/api";
import { date, dateHeure, nombre, pourcent } from "../../utils/format";
import { couleurSure, echapper, lienSur } from "../../utils/html";

export interface Exemple {
  idu: string;
  titre: string;
  detail: string;
}

/** Contexte partagé par les blocs d'une même fiche */
interface Contexte {
  regleMarginale: string;
}

const COULEURS_PPR: Record<string, string> = { rouge: "#d7191c", bleu: "#2c7bb6", blanc: "#f2f2f2" };
const ETAT_PPR: Record<string, string> = { "approuvé": "ok", "prescrit": "attention", "anticipé": "attention" };

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
export function rendreAccueil(exemples: readonly Exemple[]): string {
  return `
    <div class="accueil">
      <h2>Fiche parcelle</h2>
      <p>Cliquez sur une parcelle de la carte, ou recherchez une adresse, pour voir son zonage,
        ses servitudes et les risques qui la concernent, avec la source et la date de chaque information.</p>
      <p>Quelques exemples :</p>
      <div class="exemples">
        ${exemples.map((e) => `
          <button type="button" data-idu="${echapper(e.idu)}">
            <strong>${echapper(e.titre)}</strong><span>${echapper(e.detail)} · ${echapper(e.idu)}</span>
          </button>`).join("")}
      </div>
    </div>`;
}

export const rendreAucuneParcelle = () => `
  <div class="vide"><strong>Aucune parcelle à cet endroit.</strong><br>
  Le point est hors des 6 communes du périmètre, ou sur le domaine public non cadastré
  (voirie, cours d'eau).</div>`;

// ---------------------------------------------------------------------------
// Fiche
// ---------------------------------------------------------------------------
export function rendreFiche(f: FicheParcelle): string {
  const p = f.parcelle;
  const ctx: Contexte = { regleMarginale: f.meta.regle_marginale };
  const titre = `
    <span class="surtitre">${echapper(p.commune)} (${echapper(p.insee)})</span>
    <h2>Parcelle ${echapper(p.section)} ${echapper(p.numero)}</h2>`;
  return `
    ${bulle(titre, `
      <p class="idu"><span>${echapper(p.idu)}</span>
        <button type="button" class="lien-bouton" id="copier-lien">Copier le lien</button></p>
      <dl class="chiffres">
        <div><dt>Contenance cadastrale</dt><dd>${nombre(p.contenance_m2)} m²</dd></div>
        <div><dt>Surface calculée</dt><dd>${nombre(p.surface_calculee_m2)} m²</dd></div>
      </dl>
      ${source(p)}
      <p class="avertissement">${echapper(f.meta.avertissement)}</p>`, { ouverte: true, classe: "fiche-entete" })}
    ${blocUrbanisme(f.urbanisme, ctx)}
    ${blocServitudes(f.servitudes, ctx)}
    ${blocRisques(f.risques, ctx)}
    ${blocAnomalies(f.anomalies)}
    <p class="note">${echapper(f.meta.regle_marginale)}<br>Fiche générée le ${dateHeure(f.meta.genere_le)}.</p>`;
}

/**
 * Section repliable de la fiche : le titre reste visible, la flèche indique
 * l'action possible (▼ déplier, ▲ replier). Repliée par défaut.
 */
function bulle(titre: string, contenu: string, { ouverte = false, classe = "" } = {}): string {
  return `
    <details class="bulle ${classe}"${ouverte ? " open" : ""}>
      <summary class="bulle-titre">
        <span class="bulle-intitule">${titre}</span>
        <span class="bulle-fleche" aria-hidden="true"></span>
      </summary>
      <div class="bulle-corps">${contenu}</div>
    </details>`;
}

function source(o: Source): string {
  if (!o.source) return "";
  const integration = o.date_integration ? ` · intégrée le ${date(o.date_integration)}` : "";
  return `<p class="source">${echapper(o.source)} · donnée du ${date(o.date_source)}${integration}</p>`;
}

function marginale(o: Intersection, ctx: Contexte): string {
  return o.marginale
    ? `<span class="etiquette marginale" title="${echapper(ctx.regleMarginale)}">marginale</span>`
    : "";
}

function lienExterne(url: string | null | undefined, texte: string): string {
  const sur = lienSur(url);
  return sur ? ` · <a href="${echapper(sur)}" target="_blank" rel="noopener">${texte}</a>` : "";
}

function blocUrbanisme(u: Urbanisme, ctx: Contexte): string {
  let doc: string;
  if (u.statut?.rnu) {
    doc = "<strong>Règlement national d'urbanisme</strong> : pas de document local.";
  } else if (u.document) {
    const d = u.document;
    doc = `<strong>${echapper(d.type)}</strong> approuvé le ${date(d.approuve_le)}, publié sur le GPU le ${date(d.publie_gpu_le)}`
      + lienExterne(d.lien, "voir le document");
  } else {
    doc = "Aucun document d'urbanisme trouvé.";
  }

  const zones = u.zones.map((z) => `
    <div class="element">
      <div class="ligne">
        <span class="puce" style="background:${couleurSure(z.couleur)}"></span>
        <span class="nom">${echapper(z.libelle)}</span>
        <span class="detail">${echapper(z.type_libelle || z.type)}</span>
        ${marginale(z, ctx)}<span class="part">${pourcent(z.part_pct)}</span>
      </div>
      ${z.libelle_long && z.libelle_long !== z.libelle ? `<p class="detail">${echapper(z.libelle_long)}</p>` : ""}
      ${z.reglement ? `<p class="detail">Règlement : ${echapper(z.reglement)}</p>` : ""}
      ${source(z)}
    </div>`).join("");

  return bulle("<h3>Urbanisme</h3>", `
    <p class="doc">${doc}</p>
    ${zones || "<p>Aucune zone du PLU sur cette parcelle.</p>"}
    ${listeObjets("Prescriptions", u.prescriptions, ctx)}
    ${listeObjets("Informations", u.informations, ctx)}`);
}

function mesure(o: ObjetUrba): string {
  if (o.forme === "lin") return `${nombre(o.longueur_m)} m`;
  if (o.forme === "surf") return pourcent(o.part_pct);
  return "ponctuel";
}

function listeObjets(titre: string, objets: ObjetUrba[], ctx: Contexte): string {
  if (!objets.length) return "";
  return `
    <details>
      <summary>${titre} (${objets.length})</summary>
      <ul>${objets.map((o) => `
        <li><strong>${echapper(o.libelle)}</strong> · ${mesure(o)} ${marginale(o, ctx)}
          ${o.texte ? `<br><span class="detail">${echapper(o.texte)}</span>` : ""}
          ${o.piece ? `<br><span class="detail">Pièce : ${echapper(o.piece)}</span>` : ""}
        </li>`).join("")}
      </ul>
    </details>`;
}

function blocServitudes(servitudes: Servitude[], ctx: Contexte): string {
  const contenu = servitudes.map((s) => `
    <div class="element">
      <div class="ligne">
        <span class="code">${echapper(s.categorie)}</span>
        <span class="nom">${echapper(s.categorie_libelle || "Servitude")}</span>
        ${marginale(s, ctx)}<span class="part">${pourcent(s.part_pct)}</span>
      </div>
      <p class="detail">${echapper(s.nom)}</p>
      ${s.actes?.length ? `
        <details><summary>Actes (${s.actes.length})</summary><ul>
          ${s.actes.map((a) => `<li>${echapper(a.intitule)}${a.date_decision ? ` · ${date(a.date_decision)}` : ""}</li>`).join("")}
        </ul></details>` : ""}
      ${source(s)}
    </div>`).join("");
  return bulle("<h3>Servitudes d'utilité publique</h3>",
    contenu || "<p>Aucune servitude publiée ne touche cette parcelle.</p>");
}

function blocRisques(r: Risques, ctx: Contexte): string {
  const zones = r.zones_reglementaires.map((ppr) => `
    <div class="element">
      <div class="ligne">
        <span class="nom">${echapper(ppr.ppr)}</span>
        <span class="detail">${echapper((ppr.risques ?? []).join(", "))}</span>
      </div>
      ${ppr.zones.map((z) => `
        <div class="ligne" style="margin-top:6px">
          <span class="puce" style="background:${COULEURS_PPR[z.couleur ?? ""] ?? "#9aa3af"}"></span>
          <span><strong>${echapper(z.code)}</strong> · ${echapper(z.nom)}</span>
          ${marginale(z, ctx)}<span class="part">${pourcent(z.part_pct)}</span>
        </div>
        ${source(z)}`).join("")}
      <p class="detail">${echapper(ppr.etat)} le ${date(ppr.approuve_le)} (${echapper(ppr.id_gaspar)})
        ${lienExterne(ppr.reglement, "règlement")}</p>
    </div>`).join("");

  const pprCommune = r.ppr_commune.map((ppr) => {
    const quand = ppr.approuve_le ? `approuvé le ${date(ppr.approuve_le)}`
      : ppr.prescrit_le ? `prescrit le ${date(ppr.prescrit_le)}` : "";
    return `
      <li><strong>${echapper(ppr.ppr)}</strong> · ${echapper(ppr.famille)} ${echapper((ppr.risques ?? []).join(", "))}
        <br><span class="etiquette ${ETAT_PPR[ppr.etat] ?? "neutre"}">${echapper(ppr.etat)}</span>
        ${quand}
        ${ppr.parcelle_en_zone ? '<span class="etiquette danger">parcelle concernée</span>' : ""}
        ${!ppr.zonage_disponible ? '<span class="etiquette neutre">zonage non publié</span>' : ""}
      </li>`;
  }).join("");

  return bulle("<h3>Risques</h3>", `
    ${zones || "<p>Parcelle hors des zones réglementaires de PPR publiées.</p>"}
    ${pprCommune ? `
      <details ${zones ? "" : "open"}><summary>Plans de prévention de la commune (${r.ppr_commune.length})</summary>
        <ul>${pprCommune}</ul>
        <p class="source">Source : Géorisques (procédures), DDT (zonages)</p>
      </details>` : ""}`);
}

function blocAnomalies(anomalies: Anomalie[]): string {
  if (!anomalies.length) return "";
  return bulle("<h3>Contrôles qualité</h3>", `
    <ul>${anomalies.map((a) => `
      <li><span class="etiquette ${a.gravite === "bloquant" ? "danger" : "attention"}">${echapper(a.gravite)}</span>
        ${echapper(a.message)}</li>`).join("")}</ul>`);
}

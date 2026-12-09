// Gabarits HTML de l'onglet « Veille » : fonctions pures (données → HTML échappé)
import type { EvenementVeille, JournalVeille, PassageVeille } from "../../types/api";
import { date, dateHeure, nombre } from "../../utils/format";
import { echapper } from "../../utils/html";

/** Libellé et classe d'étiquette */
type Etiquette = readonly [libelle: string, classe: string];

const EVENEMENTS: Record<string, Etiquette> = {
  nouveau: ["Nouveau", "ok"],
  modifie: ["Modifié", "attention"],
  disparu: ["Disparu", "danger"],
  erreur: ["Erreur de source", "danger"],
};

const STATUTS: Record<string, Etiquette> = {
  ok: ["terminé", "ok"],
  partiel: ["partiel", "attention"],
  echec: ["échec", "danger"],
  en_cours: ["en cours", "neutre"],
};

const statut = (p: PassageVeille): Etiquette => STATUTS[p.statut] ?? [p.statut, "neutre"];

export function rendreVeille(v: JournalVeille, filtreCommune: boolean): string {
  const aIntegrer = v.a_integrer
    ? `<p class="erreur" style="margin-top:12px">${v.a_integrer} changement(s) en attente d'intégration.</p>`
    : "";
  return `${dernierPassage(v.passages[0])}${aIntegrer}
    <h2 style="margin-top:18px">Journal (90 jours)</h2>
    ${journal(v.journal, filtreCommune)}
    ${historique(v.passages)}`;
}

function dernierPassage(p: PassageVeille | undefined): string {
  if (!p) return '<p class="vide">Aucun passage de veille enregistré.</p>';
  const [libelle, classe] = statut(p);
  return `
    <div class="passage">
      <div class="ligne"><strong>Dernier passage</strong><span class="etiquette ${classe}">${echapper(libelle)}</span>
        <time class="part">${dateHeure(p.debut)}</time></div>
      <p>${nombre(p.nb_verifications)} vérifications · ${nombre(p.nb_changements)} changement(s)
        · ${nombre(p.nb_erreurs)} erreur(s) · ${p.declencheur === "cron" ? "automatique" : "lancé à la main"}</p>
      <p>Passage automatique chaque matin (GitHub Actions) : GPU, Géorisques, DDT et cadastre sont comparés
        à l'état enregistré ; un changement relance l'intégration de la commune.</p>
    </div>`;
}

function etatIntegration(e: EvenementVeille): string {
  if (e.a_integrer) return '<span class="etiquette attention">à intégrer</span>';
  if (e.integre_le) return `<span class="etiquette ok">intégré le ${date(e.integre_le)}</span>`;
  return '<span class="etiquette neutre">à vérifier</span>';
}

function journal(evenements: EvenementVeille[], filtreCommune: boolean): string {
  if (!evenements.length) {
    return `
      <p class="vide">Aucun changement détecté sur les 90 derniers jours${filtreCommune ? " pour cette commune" : ""} :
        les sources suivies sont identiques à l'état intégré.</p>`;
  }
  return `
    <ul class="journal">${evenements.map((e) => {
      const [libelle, classe] = EVENEMENTS[e.evenement] ?? [e.evenement, "neutre"];
      const champs = e.champs_modifies?.length ? ` · champs : ${echapper(e.champs_modifies.join(", "))}` : "";
      return `
        <li class="evt">
          <div class="ligne"><span class="etiquette ${classe}">${echapper(libelle)}</span><strong>${echapper(e.commune)}</strong>
            ${etatIntegration(e)}<time>${dateHeure(e.detecte_le)}</time></div>
          <p class="resume">${echapper(e.resume)}</p>
          <p class="source">${echapper(e.theme)} · ${echapper(e.source)}${champs}</p>
        </li>`;
    }).join("")}
    </ul>`;
}

function historique(passages: PassageVeille[]): string {
  if (passages.length < 2) return "";
  return `
    <details><summary>Derniers passages (${passages.length})</summary>
      <table class="passages">
        <thead><tr><th>Date</th><th>Mode</th><th>Statut</th><th>Changements</th></tr></thead>
        <tbody>${passages.map((p) => `
          <tr><td>${dateHeure(p.debut)}</td>
            <td>${p.declencheur === "cron" ? "auto" : "manuel"}${p.initialisation ? " (état initial)" : ""}</td>
            <td>${echapper(statut(p)[0])}</td><td>${nombre(p.nb_changements)}</td></tr>`).join("")}
        </tbody>
      </table>
    </details>`;
}

// Viewer Urbanisme & risques : carte Leaflet, couches WMS (GeoServer), fiche parcelle
// et journal de veille (API REST Supabase), recherche d'adresse (Géoplateforme / BAN).
"use strict";

const CONFIG = window.POC_CONFIG;

// ---------------------------------------------------------------------------
// Outils
// ---------------------------------------------------------------------------
const $ = (sel, racine = document) => racine.querySelector(sel);

const echapper = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const lienSur = (u) => (/^https?:\/\//i.test(u || "") ? u : null);

function date(v) {
  if (!v) return "—";
  // « 2023-11-06 » : date sans heure, à lire telle quelle (pas de décalage de fuseau)
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const d = new Date(v);
  return isNaN(d) ? echapper(v) : d.toLocaleDateString("fr-FR");
}

function dateHeure(v) {
  const d = new Date(v);
  return isNaN(d) ? "—" : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

const nombre = (n) => (n == null ? "—" : Number(n).toLocaleString("fr-FR"));
const pourcent = (n) => (n == null ? "" : `${Number(n).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`);
const couleurSure = (c) => (/^#[0-9a-f]{3,8}$/i.test(c || "") ? c : "#9aa3af");

async function rpc(fonction, args = {}) {
  const reponse = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/${fonction}`, {
    method: "POST",
    headers: { apikey: CONFIG.supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (reponse.status === 404) return null;
  if (!reponse.ok) throw new Error(`Erreur de l'API (${fonction}, HTTP ${reponse.status})`);
  return reponse.json();
}

// ---------------------------------------------------------------------------
// Carte
// ---------------------------------------------------------------------------
const carte = L.map("carte", { minZoom: 9, maxZoom: 20, zoomSnap: 0.5 }).setView([44.56, 4.72], 12);
carte.attributionControl.setPrefix(false);
L.control.scale({ imperial: false }).addTo(carte);

carte.createPane("wms").style.zIndex = 350;
carte.createPane("wms-haut").style.zIndex = 360;
carte.createPane("masque").style.zIndex = 420;
carte.createPane("selection").style.zIndex = 450;

const ign = (couche, format) => L.tileLayer(
  "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal" +
  `&TILEMATRIXSET=PM&LAYER=${couche}&FORMAT=${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`,
  { maxZoom: 20, maxNativeZoom: 19, attribution: 'Fonds © <a href="https://www.ign.fr/" target="_blank" rel="noopener">IGN</a>' });

const FONDS = [
  { id: "plan", titre: "Plan IGN", couche: ign("GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2", "image/png") },
  { id: "ortho", titre: "Photos aériennes", couche: ign("ORTHOIMAGERY.ORTHOPHOTOS", "image/jpeg") },
];
let fondActif = FONDS[0];
fondActif.couche.addTo(carte);

const SOURCES = "Données : cadastre Etalab, Géoportail de l'urbanisme, Géorisques, DDT 26 et 07";
const COUCHES = [
  { id: "zone_urba", titre: "Zonage des PLU", detail: "Zones U, AU, A, N", actif: true, opacite: 0.5 },
  { id: "zone_ppr", titre: "Zonages réglementaires des PPR", detail: "Zones rouges et bleues", actif: false, opacite: 0.65 },
  { id: "sup_assiette", titre: "Servitudes d'utilité publique", detail: "Patrimoine, risques, réseaux, transports", actif: false, opacite: 0.85 },
  { id: "parcelle", titre: "Parcelles cadastrales", detail: "Visibles en zoomant (échelle 1/20 000)", actif: true, opacite: 1 },
  { id: "commune", titre: "Limites communales", detail: "Les 6 communes du périmètre", actif: true, opacite: 1, imageUnique: true },
];

// Couche WMS demandée en une seule image à chaque déplacement : en tuiles, GeoServer
// répète l'étiquette d'un grand polygone (nom de commune) dans chaque tuile.
const WmsImageUnique = L.Layer.extend({
  initialize(url, params, options) {
    this._url = url;
    this._params = params;
    L.setOptions(this, options);
  },
  onAdd(map) {
    map.on("moveend", this._actualiser, this);
    this._actualiser();
  },
  onRemove(map) {
    map.off("moveend", this._actualiser, this);
    for (const img of [this._image, this._suivante]) if (img) map.removeLayer(img);
    this._image = this._suivante = null;
  },
  setOpacity(opacite) {
    this.options.opacity = opacite;
    for (const img of [this._image, this._suivante]) img?.setOpacity(opacite);
    return this;
  },
  _actualiser() {
    const map = this._map;
    const limites = map.getBounds();
    const taille = map.getSize();
    const so = L.CRS.EPSG3857.project(limites.getSouthWest());
    const ne = L.CRS.EPSG3857.project(limites.getNorthEast());
    const url = this._url + L.Util.getParamString({
      ...this._params, service: "WMS", request: "GetMap", version: "1.1.1", styles: "",
      format: "image/png", transparent: true, srs: "EPSG:3857",
      bbox: [so.x, so.y, ne.x, ne.y].join(","), width: taille.x, height: taille.y,
    });
    if (this._suivante) map.removeLayer(this._suivante);
    const img = L.imageOverlay(url, limites, { opacity: this.options.opacity, pane: this.options.pane, interactive: false });
    this._suivante = img;
    img.once("load", () => {
      if (this._suivante !== img) return;
      if (this._image) map.removeLayer(this._image);
      this._image = img;
      this._suivante = null;
    });
    img.addTo(map);
  },
});

COUCHES.forEach((c, i) => {
  if (c.imageUnique) {
    c.couche = new WmsImageUnique(CONFIG.wmsUrl, { layers: `poc:${c.id}` },
      { opacity: c.opacite, pane: "wms-haut", attribution: SOURCES });
    if (c.actif) c.couche.addTo(carte);
    return;
  }
  c.couche = L.tileLayer.wms(CONFIG.wmsUrl, {
    layers: `poc:${c.id}`, format: "image/png", transparent: true, version: "1.1.1",
    tileSize: 512, opacity: c.opacite, pane: "wms", zIndex: i + 1, attribution: SOURCES,
  });
  if (c.actif) c.couche.addTo(carte);
});

// Masque autour du périmètre et contour (chargés au démarrage, voir initialiser())
function dessinerPerimetre(perimetre) {
  const union = perimetre.union;
  const polygones = union.type === "Polygon" ? [union.coordinates] : union.coordinates;
  const anneauxExterieurs = polygones.map((p) => p[0].map(([lon, lat]) => [lat, lon]));
  const monde = [[-89, -179.9], [-89, 179.9], [89, 179.9], [89, -179.9]];
  L.polygon([monde, ...anneauxExterieurs], {
    pane: "masque", stroke: false, fillColor: "#1c2430", fillOpacity: 0.32, interactive: false,
  }).addTo(carte);
  const contour = L.geoJSON(union, {
    pane: "masque", interactive: false, style: { color: "#1c2430", weight: 2.5, fill: false },
  }).addTo(carte);
  if (!location.hash.includes("parcelle=")) carte.fitBounds(contour.getBounds(), { padding: [10, 10], animate: false });
}

// Parcelle sélectionnée
const selection = L.geoJSON(null, {
  pane: "selection", interactive: false,
  style: { color: "#ffbf00", weight: 4, fillColor: "#ffbf00", fillOpacity: 0.18 },
}).addTo(carte);
let marqueurAdresse = null;

// ---------------------------------------------------------------------------
// Panneau et onglets
// ---------------------------------------------------------------------------
const panneau = $("#panneau");
const onglets = [...document.querySelectorAll('[role="tab"]')];

function ouvrirOnglet(nom) {
  for (const o of onglets) {
    const actif = o.id === `onglet-${nom}`;
    o.setAttribute("aria-selected", actif);
    o.tabIndex = actif ? 0 : -1;
    $(`#${o.getAttribute("aria-controls")}`).hidden = !actif;
  }
  deplier(true);
}

onglets.forEach((o, i) => {
  o.addEventListener("click", () => ouvrirOnglet(o.id.replace("onglet-", "")));
  o.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const suivant = onglets[(i + (e.key === "ArrowRight" ? 1 : onglets.length - 1)) % onglets.length];
    suivant.focus();
    suivant.click();
  });
});

function deplier(ouvert) {
  panneau.classList.toggle("replie", !ouvert);
  $("#replier").setAttribute("aria-expanded", ouvert);
  $("#replier").setAttribute("aria-label", ouvert ? "Replier le panneau" : "Déplier le panneau");
  setTimeout(() => carte.invalidateSize(), 50);
}
$("#replier").addEventListener("click", () => deplier(panneau.classList.contains("replie")));

// ---------------------------------------------------------------------------
// Fiche parcelle
// ---------------------------------------------------------------------------
const vueFiche = $("#vue-fiche");
const EXEMPLES = [
  { idu: "26198000ZB0618", titre: "Montélimar : zone urbaine", detail: "Zone UI du PLU" },
  { idu: "26339000ZM0076", titre: "Savasse : zone agricole", detail: "Zone A, PPR et servitude PM1" },
  { idu: "07319000BM0190", titre: "Le Teil : zone rouge du PPRi", detail: "Inondation, risque fort" },
  { idu: "26198000AS0352", titre: "Montélimar : site patrimonial", detail: "Servitude AC4 (SPR)" },
];

function afficherAccueil() {
  vueFiche.innerHTML = `
    <div class="accueil">
      <h2>Fiche parcelle</h2>
      <p>Cliquez sur une parcelle de la carte, ou recherchez une adresse, pour voir son zonage,
        ses servitudes et les risques qui la concernent, avec la source et la date de chaque information.</p>
      <p>Quelques exemples :</p>
      <div class="exemples">
        ${EXEMPLES.map((e) => `
          <button type="button" data-idu="${e.idu}">
            <strong>${echapper(e.titre)}</strong><span>${echapper(e.detail)} · ${e.idu}</span>
          </button>`).join("")}
      </div>
    </div>`;
  vueFiche.querySelectorAll("[data-idu]").forEach((b) =>
    b.addEventListener("click", () => chargerFiche(b.dataset.idu, true)));
}

let demande = 0; // ignore les réponses arrivées après un clic plus récent

async function chargerParPoint(latlng) {
  const n = ++demande;
  ouvrirOnglet("fiche");
  vueFiche.innerHTML = '<p class="attente">Recherche de la parcelle…</p>';
  try {
    const p = await rpc("parcelle_au_point", { p_lon: latlng.lng, p_lat: latlng.lat });
    if (n !== demande) return;
    if (!p) {
      selection.clearLayers();
      vueFiche.innerHTML = `
        <div class="vide"><strong>Aucune parcelle à cet endroit.</strong><br>
        Le point est hors des 6 communes du périmètre, ou sur le domaine public non cadastré
        (voirie, cours d'eau).</div>`;
      return;
    }
    await chargerFiche(p.idu, false, n);
  } catch (err) {
    if (n === demande) vueFiche.innerHTML = `<p class="erreur">${echapper(err.message)}</p>`;
  }
}

async function chargerFiche(idu, zoomer, n = ++demande) {
  ouvrirOnglet("fiche");
  vueFiche.innerHTML = `<p class="attente">Chargement de la fiche ${echapper(idu)}…</p>`;
  try {
    const fiche = await rpc("fiche_parcelle", { p_idu: idu });
    if (n !== demande) return;
    if (!fiche) {
      vueFiche.innerHTML = `<p class="erreur">Parcelle ${echapper(idu)} inconnue (communes du périmètre uniquement).</p>`;
      return;
    }
    selection.clearLayers().addData(fiche.geometrie);
    if (zoomer) carte.fitBounds(selection.getBounds(), { maxZoom: 18, padding: [30, 30] });
    history.replaceState(null, "", `#parcelle=${fiche.parcelle.idu}`);
    vueFiche.innerHTML = rendreFiche(fiche);
    vueFiche.scrollTop = 0;
    $("#copier-lien", vueFiche)?.addEventListener("click", copierLien);
  } catch (err) {
    if (n === demande) vueFiche.innerHTML = `<p class="erreur">${echapper(err.message)}</p>`;
  }
}

async function copierLien(e) {
  try {
    await navigator.clipboard.writeText(location.href);
    e.target.textContent = "Lien copié";
  } catch {
    e.target.textContent = "Copie impossible : utilisez l'adresse de la page";
  }
}

const source = (o) => o && o.source
  ? `<p class="source">${echapper(o.source)} · donnée du ${date(o.date_source)}${o.date_integration ? ` · intégrée le ${date(o.date_integration)}` : ""}</p>`
  : "";

let regleMarginale = "";
const marginale = (o) => (o.marginale
  ? `<span class="etiquette marginale" title="${echapper(regleMarginale)}">marginale</span>` : "");

function rendreFiche(f) {
  const p = f.parcelle;
  regleMarginale = f.meta.regle_marginale;
  return `
    <header class="fiche-entete">
      <p class="surtitre">${echapper(p.commune)} (${echapper(p.insee)})</p>
      <h2>Parcelle ${echapper(p.section)} ${echapper(p.numero)}</h2>
      <p class="idu"><span>${echapper(p.idu)}</span>
        <button type="button" class="lien-bouton" id="copier-lien">Copier le lien</button></p>
      <dl class="chiffres">
        <div><dt>Contenance cadastrale</dt><dd>${nombre(p.contenance_m2)} m²</dd></div>
        <div><dt>Surface calculée</dt><dd>${nombre(p.surface_calculee_m2)} m²</dd></div>
      </dl>
      ${source(p)}
    </header>
    <p class="avertissement">${echapper(f.meta.avertissement)}</p>
    ${blocUrbanisme(f.urbanisme)}
    ${blocServitudes(f.servitudes)}
    ${blocRisques(f.risques)}
    ${blocAnomalies(f.anomalies)}
    <p class="note">${echapper(f.meta.regle_marginale)}<br>Fiche générée le ${dateHeure(f.meta.genere_le)}.</p>`;
}

function blocUrbanisme(u) {
  let doc;
  if (u.statut?.rnu) {
    doc = "<strong>Règlement national d'urbanisme</strong> : pas de document local.";
  } else if (u.document) {
    const d = u.document;
    const lien = lienSur(d.lien);
    doc = `<strong>${echapper(d.type)}</strong> approuvé le ${date(d.approuve_le)}, publié sur le GPU le ${date(d.publie_gpu_le)}`
      + (lien ? ` · <a href="${echapper(lien)}" target="_blank" rel="noopener">voir le document</a>` : "");
  } else {
    doc = "Aucun document d'urbanisme trouvé.";
  }
  const zones = u.zones.map((z) => `
    <div class="element">
      <div class="ligne">
        <span class="puce" style="background:${couleurSure(z.couleur)}"></span>
        <span class="nom">${echapper(z.libelle)}</span>
        <span class="detail">${echapper(z.type_libelle || z.type)}</span>
        ${marginale(z)}<span class="part">${pourcent(z.part_pct)}</span>
      </div>
      ${z.libelle_long && z.libelle_long !== z.libelle ? `<p class="detail">${echapper(z.libelle_long)}</p>` : ""}
      ${z.reglement ? `<p class="detail">Règlement : ${echapper(z.reglement)}</p>` : ""}
      ${source(z)}
    </div>`).join("");
  return `
    <section class="bloc">
      <h3>Urbanisme</h3>
      <p class="doc">${doc}</p>
      ${zones || "<p>Aucune zone du PLU sur cette parcelle.</p>"}
      ${listeObjets("Prescriptions", u.prescriptions)}
      ${listeObjets("Informations", u.informations)}
    </section>`;
}

function listeObjets(titre, objets) {
  if (!objets.length) return "";
  const mesure = (o) => (o.forme === "lin" ? `${nombre(o.longueur_m)} m` : o.forme === "surf" ? pourcent(o.part_pct) : "ponctuel");
  return `
    <details>
      <summary>${titre} (${objets.length})</summary>
      <ul>${objets.map((o) => `
        <li><strong>${echapper(o.libelle)}</strong> · ${mesure(o)} ${marginale(o)}
          ${o.texte ? `<br><span class="detail">${echapper(o.texte)}</span>` : ""}
          ${o.piece ? `<br><span class="detail">Pièce : ${echapper(o.piece)}</span>` : ""}
        </li>`).join("")}
      </ul>
    </details>`;
}

function blocServitudes(servitudes) {
  const contenu = servitudes.map((s) => `
    <div class="element">
      <div class="ligne">
        <span class="code">${echapper(s.categorie)}</span>
        <span class="nom">${echapper(s.categorie_libelle || "Servitude")}</span>
        ${marginale(s)}<span class="part">${pourcent(s.part_pct)}</span>
      </div>
      <p class="detail">${echapper(s.nom)}</p>
      ${s.actes?.length ? `
        <details><summary>Actes (${s.actes.length})</summary><ul>
          ${s.actes.map((a) => `<li>${echapper(a.intitule)}${a.date_decision ? ` · ${date(a.date_decision)}` : ""}</li>`).join("")}
        </ul></details>` : ""}
      ${source(s)}
    </div>`).join("");
  return `
    <section class="bloc">
      <h3>Servitudes d'utilité publique</h3>
      ${contenu || "<p>Aucune servitude publiée ne touche cette parcelle.</p>"}
    </section>`;
}

const COULEURS_PPR = { rouge: "#d7191c", bleu: "#2c7bb6", blanc: "#f2f2f2" };
const ETAT_PPR = { "approuvé": "ok", "prescrit": "attention", "anticipé": "attention" };

function blocRisques(r) {
  const zones = r.zones_reglementaires.map((ppr) => {
    const lien = lienSur(ppr.reglement);
    return `
      <div class="element">
        <div class="ligne">
          <span class="nom">${echapper(ppr.ppr)}</span>
          <span class="detail">${echapper((ppr.risques || []).join(", "))}</span>
        </div>
        ${ppr.zones.map((z) => `
          <div class="ligne" style="margin-top:6px">
            <span class="puce" style="background:${COULEURS_PPR[z.couleur] || "#9aa3af"}"></span>
            <span><strong>${echapper(z.code)}</strong> · ${echapper(z.nom)}</span>
            ${marginale(z)}<span class="part">${pourcent(z.part_pct)}</span>
          </div>
          ${source(z)}`).join("")}
        <p class="detail">${echapper(ppr.etat)} le ${date(ppr.approuve_le)} (${echapper(ppr.id_gaspar)})
          ${lien ? ` · <a href="${echapper(lien)}" target="_blank" rel="noopener">règlement</a>` : ""}</p>
      </div>`;
  }).join("");

  const pprCommune = r.ppr_commune.map((ppr) => `
    <li><strong>${echapper(ppr.ppr)}</strong> · ${echapper(ppr.famille)} ${echapper((ppr.risques || []).join(", "))}
      <br><span class="etiquette ${ETAT_PPR[ppr.etat] || "neutre"}">${echapper(ppr.etat)}</span>
      ${ppr.approuve_le ? `approuvé le ${date(ppr.approuve_le)}` : ppr.prescrit_le ? `prescrit le ${date(ppr.prescrit_le)}` : ""}
      ${ppr.parcelle_en_zone ? '<span class="etiquette danger">parcelle concernée</span>' : ""}
      ${!ppr.zonage_disponible ? '<span class="etiquette neutre">zonage non publié</span>' : ""}
    </li>`).join("");

  return `
    <section class="bloc">
      <h3>Risques</h3>
      ${zones || "<p>Parcelle hors des zones réglementaires de PPR publiées.</p>"}
      ${pprCommune ? `
        <details ${zones ? "" : "open"}><summary>Plans de prévention de la commune (${r.ppr_commune.length})</summary>
          <ul>${pprCommune}</ul>
          <p class="source">Source : Géorisques (procédures), DDT (zonages)</p>
        </details>` : ""}
    </section>`;
}

function blocAnomalies(anomalies) {
  if (!anomalies.length) return "";
  return `
    <section class="bloc">
      <h3>Contrôles qualité</h3>
      <ul>${anomalies.map((a) => `<li><span class="etiquette ${a.gravite === "bloquant" ? "danger" : "attention"}">${echapper(a.gravite)}</span> ${echapper(a.message)}</li>`).join("")}</ul>
    </section>`;
}

carte.on("click", (e) => chargerParPoint(e.latlng));

// ---------------------------------------------------------------------------
// Veille
// ---------------------------------------------------------------------------
const filtreCommune = $("#filtre-commune");
const EVENEMENTS = {
  nouveau: ["Nouveau", "ok"], modifie: ["Modifié", "attention"],
  disparu: ["Disparu", "danger"], erreur: ["Erreur de source", "danger"],
};
const STATUTS = { ok: ["terminé", "ok"], partiel: ["partiel", "attention"], echec: ["échec", "danger"], en_cours: ["en cours", "neutre"] };

async function chargerVeille() {
  const contenu = $("#veille-contenu");
  contenu.innerHTML = '<p class="attente">Chargement du journal…</p>';
  try {
    const v = await rpc("journal_veille", { p_insee: filtreCommune.value || null });
    if (filtreCommune.options.length === 1) {
      for (const c of v.communes) filtreCommune.add(new Option(`${c.nom} (${c.insee})`, c.insee));
    }
    if (!filtreCommune.value) majCompteur(v.a_integrer);
    contenu.innerHTML = rendreVeille(v);
  } catch (err) {
    contenu.innerHTML = `<p class="erreur">${echapper(err.message)}</p>`;
  }
}

function majCompteur(n) {
  const c = $("#compteur-veille");
  c.hidden = !n;
  c.textContent = n;
  c.title = `${n} changement(s) à intégrer`;
}

function rendreVeille(v) {
  const dernier = v.passages[0];
  const [statut, classe] = dernier ? STATUTS[dernier.statut] || [dernier.statut, "neutre"] : [];
  const passage = dernier ? `
    <div class="passage">
      <div class="ligne"><strong>Dernier passage</strong><span class="etiquette ${classe}">${echapper(statut)}</span>
        <time class="part">${dateHeure(dernier.debut)}</time></div>
      <p>${nombre(dernier.nb_verifications)} vérifications · ${nombre(dernier.nb_changements)} changement(s)
        · ${nombre(dernier.nb_erreurs)} erreur(s) · ${dernier.declencheur === "cron" ? "automatique" : "lancé à la main"}</p>
      <p>Passage automatique chaque matin (GitHub Actions) : GPU, Géorisques, DDT et cadastre sont comparés
        à l'état enregistré ; un changement relance l'intégration de la commune.</p>
    </div>` : '<p class="vide">Aucun passage de veille enregistré.</p>';

  const aIntegrer = v.a_integrer
    ? `<p class="erreur" style="margin-top:12px">${v.a_integrer} changement(s) en attente d'intégration.</p>` : "";

  const journal = v.journal.length ? `
    <ul class="journal">${v.journal.map((j) => {
      const [libelle, cls] = EVENEMENTS[j.evenement] || [j.evenement, "neutre"];
      const etat = j.a_integrer
        ? '<span class="etiquette attention">à intégrer</span>'
        : j.integre_le
          ? `<span class="etiquette ok">intégré le ${date(j.integre_le)}</span>`
          : '<span class="etiquette neutre">à vérifier</span>';
      return `
        <li class="evt">
          <div class="ligne"><span class="etiquette ${cls}">${libelle}</span><strong>${echapper(j.commune)}</strong>
            ${etat}<time>${dateHeure(j.detecte_le)}</time></div>
          <p class="resume">${echapper(j.resume)}</p>
          <p class="source">${echapper(j.theme)} · ${echapper(j.source)}${j.champs_modifies?.length ? ` · champs : ${echapper(j.champs_modifies.join(", "))}` : ""}</p>
        </li>`;
    }).join("")}
    </ul>` : `
    <p class="vide">Aucun changement détecté sur les 90 derniers jours${filtreCommune.value ? " pour cette commune" : ""} :
      les sources suivies sont identiques à l'état intégré.</p>`;

  const historique = v.passages.length > 1 ? `
    <details><summary>Derniers passages (${v.passages.length})</summary>
      <table class="passages">
        <thead><tr><th>Date</th><th>Mode</th><th>Statut</th><th>Changements</th></tr></thead>
        <tbody>${v.passages.map((p) => `
          <tr><td>${dateHeure(p.debut)}</td><td>${p.declencheur === "cron" ? "auto" : "manuel"}${p.initialisation ? " (état initial)" : ""}</td>
            <td>${echapper((STATUTS[p.statut] || [p.statut])[0])}</td><td>${nombre(p.nb_changements)}</td></tr>`).join("")}
        </tbody>
      </table>
    </details>` : "";

  return `${passage}${aIntegrer}<h2 style="margin-top:18px">Journal (90 jours)</h2>${journal}${historique}`;
}

filtreCommune.addEventListener("change", chargerVeille);

// ---------------------------------------------------------------------------
// Couches et fonds
// ---------------------------------------------------------------------------
function construireCouches() {
  $("#fonds").innerHTML = FONDS.map((f) => `
    <label><input type="radio" name="fond" value="${f.id}" ${f === fondActif ? "checked" : ""}> ${f.titre}</label>`).join("");
  $("#fonds").addEventListener("change", (e) => {
    carte.removeLayer(fondActif.couche);
    fondActif = FONDS.find((f) => f.id === e.target.value);
    fondActif.couche.addTo(carte);
  });

  const legende = (id) => `${CONFIG.wmsUrl}?service=WMS&version=1.1.1&request=GetLegendGraphic&format=image/png`
    + `&layer=poc:${id}&legend_options=fontAntiAliasing:true;fontSize:11;forceLabels:on`;
  const liste = $("#couches");
  // ordre d'affichage : de la couche du dessus à celle du dessous
  for (const c of [...COUCHES].reverse()) {
    const li = document.createElement("li");
    li.innerHTML = `
      <div class="ligne">
        <label><input type="checkbox" ${c.actif ? "checked" : ""}> ${echapper(c.titre)}</label>
        <input type="range" min="0" max="1" step="0.05" value="${c.opacite}" aria-label="Opacité : ${echapper(c.titre)}">
      </div>
      <p class="detail">${echapper(c.detail)}</p>
      <details><summary>Légende</summary><img loading="lazy" alt="Légende : ${echapper(c.titre)}" src="${legende(c.id)}"></details>`;
    li.querySelector('[type="checkbox"]').addEventListener("change", (e) =>
      (e.target.checked ? c.couche.addTo(carte) : carte.removeLayer(c.couche)));
    li.querySelector('[type="range"]').addEventListener("input", (e) => c.couche.setOpacity(+e.target.value));
    liste.append(li);
  }
  $("#url-wms").textContent = CONFIG.wmsUrl;
}

// ---------------------------------------------------------------------------
// Recherche d'adresse (Base adresse nationale, service de la Géoplateforme)
// ---------------------------------------------------------------------------
const champ = $("#adresse");
const suggestions = $("#suggestions");
let resultats = [];
let choix = -1;
let minuterie;

champ.addEventListener("input", () => {
  clearTimeout(minuterie);
  const q = champ.value.trim();
  if (q.length < 3) return fermerSuggestions();
  minuterie = setTimeout(() => chercherAdresse(q), 250);
});

async function chercherAdresse(q) {
  try {
    const url = `https://data.geopf.fr/geocodage/search?limit=6&lat=44.56&lon=4.72&q=${encodeURIComponent(q)}`;
    const r = await fetch(url);
    if (!r.ok) throw new Error();
    const d = await r.json();
    if (champ.value.trim() !== q) return;
    resultats = d.features;
    choix = -1;
    suggestions.innerHTML = resultats.length
      ? resultats.map((f, i) => `<li role="option" id="sugg-${i}" aria-selected="false">${echapper(f.properties.label)}
          <small>${echapper(f.properties.context)}</small></li>`).join("")
      : '<li role="option" aria-disabled="true">Aucune adresse trouvée</li>';
    suggestions.hidden = false;
    champ.setAttribute("aria-expanded", "true");
  } catch {
    suggestions.innerHTML = '<li role="option" aria-disabled="true">Service d\'adresses indisponible</li>';
    suggestions.hidden = false;
  }
}

function fermerSuggestions() {
  suggestions.hidden = true;
  champ.setAttribute("aria-expanded", "false");
  champ.removeAttribute("aria-activedescendant");
}

function surligner(i) {
  choix = i;
  suggestions.querySelectorAll("li").forEach((li, k) => li.setAttribute("aria-selected", k === i));
  if (i >= 0) champ.setAttribute("aria-activedescendant", `sugg-${i}`);
}

function allerA(f) {
  const [lon, lat] = f.geometry.coordinates;
  const latlng = L.latLng(lat, lon);
  champ.value = f.properties.label;
  fermerSuggestions();
  if (marqueurAdresse) carte.removeLayer(marqueurAdresse);
  marqueurAdresse = L.marker(latlng, {
    icon: L.divIcon({ className: "marqueur-adresse", iconSize: [14, 14] }), interactive: false, pane: "selection",
  }).addTo(carte);
  const type = f.properties.type;
  carte.setView(latlng, type === "housenumber" ? 18 : type === "street" ? 17 : 14);
  if (type === "housenumber" || type === "locality") chargerParPoint(latlng);
}

champ.addEventListener("keydown", (e) => {
  if (suggestions.hidden || !resultats.length) return;
  if (e.key === "ArrowDown") { e.preventDefault(); surligner((choix + 1) % resultats.length); }
  else if (e.key === "ArrowUp") { e.preventDefault(); surligner((choix - 1 + resultats.length) % resultats.length); }
  else if (e.key === "Escape") fermerSuggestions();
  else if (e.key === "Enter") { e.preventDefault(); allerA(resultats[Math.max(choix, 0)]); }
});
suggestions.addEventListener("mousedown", (e) => {
  const li = e.target.closest("li[id]");
  if (li) { e.preventDefault(); allerA(resultats[+li.id.split("-")[1]]); }
});
champ.addEventListener("blur", () => setTimeout(fermerSuggestions, 150));
$(".recherche").addEventListener("submit", (e) => e.preventDefault());

// ---------------------------------------------------------------------------
// Démarrage
// ---------------------------------------------------------------------------
async function initialiser() {
  construireCouches();
  afficherAccueil();
  if (window.matchMedia("(max-width: 760px)").matches) deplier(false);

  // Liens directs : #parcelle=07319000BM0190, #onglet=veille, #onglet=couches
  const params = new URLSearchParams(location.hash.slice(1));
  const idu = params.get("parcelle");
  if (idu) chargerFiche(idu, true);
  else if (["veille", "couches"].includes(params.get("onglet"))) ouvrirOnglet(params.get("onglet"));

  rpc("perimetre").then(dessinerPerimetre).catch((err) => console.error(err));
  chargerVeille();
}

initialiser();

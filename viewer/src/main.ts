// Point d'entrée du viewer : assemble la carte, les services et les vues du panneau.
import "leaflet/dist/leaflet.css";
import "./styles/style.css";

import * as L from "leaflet";
import { creerCarte } from "./carte/carte";
import { GestionCouches } from "./carte/couches";
import { GestionFonds } from "./carte/fonds";
import { dessinerPerimetre } from "./carte/perimetre";
import { Selection } from "./carte/selection";
import { api } from "./services/api";
import { designeUneParcelle, zoomPourAdresse } from "./services/geocodage";
import { element } from "./utils/dom";
import { lireLienDirect } from "./utils/lien-direct";
import { VueAmeliorations } from "./ui/ameliorations/vue-ameliorations";
import { VueCouches } from "./ui/couches/vue-couches";
import { VueErreurs } from "./ui/erreurs/vue-erreurs";
import { VueFiche } from "./ui/fiche/vue-fiche";
import { MenuCarte } from "./ui/menu-carte";
import { Panneau } from "./ui/panneau";
import { RechercheAdresse } from "./ui/recherche/recherche-adresse";
import { VueSchema } from "./ui/schema/vue-schema";
import { Sections } from "./ui/sections";
import { VueVeille } from "./ui/veille/vue-veille";

const ECRAN_ETROIT = "(max-width: 760px)";

function demarrer(): void {
  // Carte
  const carte = creerCarte(element("#carte"));
  const fonds = new GestionFonds(carte);
  const couches = new GestionCouches(carte);
  const selection = new Selection(carte);

  // Panneau
  const panneau = new Panneau(carte);
  const fiche = new VueFiche(panneau, selection);
  const veille = new VueVeille();
  new VueCouches(fonds, couches).construire();

  carte.on("click", (e: L.LeafletMouseEvent) => void fiche.chargerParPoint(e.latlng));

  const sections = new Sections();
  new VueErreurs(element("#erreurs-contenu")).construire();
  new VueAmeliorations(element("#ameliorations-contenu")).construire();
  new VueSchema(element("#schema-contenu")).construire();

  const recherche = new RechercheAdresse((adresse) => {
    const [lon = 0, lat = 0] = adresse.geometry.coordinates;
    const position = L.latLng(lat, lon);
    sections.ouvrirCarte();
    selection.placerMarqueur(position);
    carte.setView(position, zoomPourAdresse(adresse));
    if (designeUneParcelle(adresse)) void fiche.chargerParPoint(position);
  });

  // Après Sections : au clic, la section doit être active avant que le menu ne s'ouvre
  new MenuCarte((option, actif) => {
    // « ia » : simple case à cocher pour l'instant, la fonctionnalité reste à développer
    if (option === "recherche") recherche.activer(actif);
  });

  // État initial : lien direct éventuel, sinon accueil
  fiche.afficherAccueil();
  if (window.matchMedia(ECRAN_ETROIT).matches) panneau.deplier(false);

  const lien = lireLienDirect();
  if (lien.parcelle) void fiche.chargerFiche(lien.parcelle, true);
  else if (lien.onglet) panneau.ouvrirOnglet(lien.onglet);

  api.perimetre()
    .then((perimetre) => {
      const emprise = dessinerPerimetre(carte, perimetre);
      // Sans parcelle demandée, on cadre sur les 6 communes
      if (!lien.parcelle) carte.fitBounds(emprise, { padding: [10, 10], animate: false });
    })
    .catch((err: unknown) => console.error(err));

  void veille.charger();
}

demarrer();

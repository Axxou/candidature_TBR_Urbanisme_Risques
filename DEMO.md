# Parcours de démonstration (5 minutes)

Viewer : https://axxou.github.io/candidature_TBR_Urbanisme_Risques/

## Avant la démonstration

- [ ] Ouvrir le viewer et cliquer sur un exemple : la fiche s'affiche (Supabase actif).
- [ ] Ouvrir le [GetCapabilities du WMS](https://poc-tbr-geomaticien.duckdns.org/geoserver/poc/wms?service=WMS&request=GetCapabilities) : document XML (VPS actif).
- [ ] Onglet *Actions* du dépôt : dernier passage de la veille au vert.
- [ ] Préparer QGIS avec la connexion WMS déjà créée, et le dépôt GitHub dans un onglet.
- [ ] Plan B sans réseau : les captures du dossier `captures/`.

## Déroulé

| Temps | Écran | Ce que je montre | Ce que je dis |
|---|---|---|---|
| 0:00 | Viewer, vue d'ensemble | Les 6 communes, le masque, le zonage | Six communes sur deux départements : deux DDT, deux façons de publier les PPR. Toutes les données sont ouvertes et intégrées automatiquement. |
| 0:30 | Exemple « Le Teil : zone rouge du PPRi » | Fiche : zone Ui, servitudes I4 et T1, zone R du PPRi | Chaque ligne porte sa source, la date de la donnée chez le producteur et la date d'intégration. C'est ce qui permet de dire d'où vient l'information et si elle est à jour. |
| 1:30 | Exemple « Montélimar : site patrimonial » | Zone UC à 1,4 % étiquetée « marginale », servitude AC4 | Le cadastre et les plans ne se superposent jamais parfaitement. Plutôt que de cacher ces petites intersections ou de les présenter comme certaines, la fiche les signale. |
| 2:15 | Recherche « place du marché Montélimar » puis clic | Recherche d'adresse, parcelle voisine | Le domaine public n'est pas cadastré : la fiche le dit au lieu de renvoyer une erreur. |
| 2:45 | Onglet *Veille*, puis GitHub *Actions* › dernier passage › *Summary* | Dernier passage, 36 vérifications, rapport | Chaque matin, la veille compare une empreinte des champs utiles de chaque source. Un changement réintègre la commune ; une source qui renvoie soudain du vide est signalée sans rien effacer. |
| 3:45 | QGIS : ajout du WMS, puis `…/geoserver/web/` dans le navigateur | Les 5 couches stylées dans QGIS ; l'administration répond 404 | Même donnée, même style pour le viewer et pour un SIG. Seul le WMS est public ; GeoServer lit la base avec un compte qui ne voit que les vues de diffusion. |
| 4:30 | README, section *Usage de l'IA* et *Limites connues* | Les erreurs repérées à chaque phase, les limites | L'IA a écrit l'essentiel du code ; mon travail a été de cadrer, de vérifier sur les données réelles et de refuser ce qui était faux. Voici ce qui a été corrigé, et ce qui reste limité. |

## Si l'on me demande d'aller plus loin

- **Le JSON brut de la fiche** : `curl` de la section *Fiche parcelle* du README.
- **Les anomalies** : table `controle.anomalie` (45 avertissements, dont 22 géométries réparées).
- **Une détection de changement** : `python veille/veille.py --dry-run` en direct.

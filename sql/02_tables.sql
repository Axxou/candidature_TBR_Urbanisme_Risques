-- =============================================================================
-- 02_tables.sql : modèle de données (standards CNIG)
-- -----------------------------------------------------------------------------
-- Conventions communes à toutes les tables de données :
--   * géométries en Lambert 93 (EPSG:2154), index spatial GIST ;
--   * traçabilité : source (libellé ou URL), date_source (date de la donnée
--     chez le producteur, si connue) et date_integration (horodatage de l'ETL) ;
--   * attributs (jsonb) : propriétés brutes reçues de la source, pour ne rien
--     perdre de ce que le modèle ne reprend pas en colonnes ;
--   * les noms de colonnes reprennent ceux des standards CNIG (en minuscules).
-- Réintégration d'une commune : l'ETL supprime puis recharge ses lignes ;
-- les suppressions en cascade gardent la base cohérente.
-- Script idempotent (create ... if not exists).
-- =============================================================================

-- =============================================================================
-- CADASTRE
-- =============================================================================
create table if not exists cadastre.parcelle (
    idu              char(14)    primary key,   -- identifiant Etalab : insee(5) + préfixe(3) + section(2) + numéro(4)
    insee            char(5)     not null,
    prefixe          char(3)     not null default '000',
    section          varchar(2)  not null,
    numero           varchar(4)  not null,
    contenance       integer,                   -- surface cadastrale en m²
    geom             geometry(MultiPolygon, 2154) not null,
    source           text        not null default 'Cadastre Etalab',
    date_source      date,                      -- champ « updated » Etalab
    date_integration timestamptz not null default now()
);
comment on table cadastre.parcelle is 'Parcelles cadastrales Etalab des communes du périmètre';
create index if not exists parcelle_geom_idx  on cadastre.parcelle using gist (geom);
create index if not exists parcelle_insee_idx on cadastre.parcelle (insee);

-- Contours des communes du périmètre (rattachement des SUP, masque du viewer)
create table if not exists cadastre.commune (
    insee            char(5)     primary key,
    nom              text        not null,
    departement      char(2)     not null,
    geom             geometry(MultiPolygon, 2154) not null,
    source           text        not null default 'geo.api.gouv.fr (Découpage administratif)',
    date_source      date,
    date_integration timestamptz not null default now()
);
comment on table cadastre.commune is 'Contours administratifs des communes du périmètre';
create index if not exists commune_geom_idx on cadastre.commune using gist (geom);

-- =============================================================================
-- URBANISME (standard CNIG PLU / CC)
-- =============================================================================

-- Statut de chaque commune : RNU ou couverte par un document
create table if not exists urba.statut_commune (
    insee            char(5)     primary key,
    est_rnu          boolean     not null,
    partition        text,                      -- DU_<insee> ou DU_<siren> (PLUi) si un document existe
    source           text        not null default 'API Carto GPU (municipality)',
    date_source      date,
    date_integration timestamptz not null default now()
);
comment on table urba.statut_commune is 'Commune soumise au RNU ou couverte par un document d''urbanisme';

-- Document d'urbanisme (classe DOC_URBA du standard CNIG)
create table if not exists urba.doc_urba (
    partition        text        primary key,   -- identifiant GPU : DU_<insee> ou DU_<siren>
    idurba           text,                      -- identifiant CNIG : <insee|siren>_<typedoc>_<datappro>
    typedoc          text        not null,      -- PLU, PLUi, POS, CC, PSMV
    etat             text,                      -- état de la procédure (codes CNIG)
    nomproc          text,                      -- dernière procédure : élaboration, révision, modification...
    datappro         date,                      -- date d'approbation
    datefin          date,
    nomreg           text,                      -- fichier du règlement
    urlreg           text,
    insee            char(5)[]   not null,      -- communes couvertes
    gpu_id           text,                      -- identifiant du document sur le GPU
    gpu_statut       text,                      -- document.gpu_status
    gpu_timestamp    timestamptz,               -- date de publication sur le GPU
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (document)',
    date_source      date,
    date_integration timestamptz not null default now()
);
comment on table urba.doc_urba is 'Documents d''urbanisme publiés sur le GPU (classe DOC_URBA)';
create index if not exists doc_urba_insee_idx on urba.doc_urba using gin (insee);

-- Nomenclature des types de zone, avec couleurs usuelles (fiche parcelle, styles SLD)
create table if not exists urba.ref_typezone (
    typezone  text primary key,
    libelle   text not null,
    couleur   char(7) not null      -- #RRGGBB
);
comment on table urba.ref_typezone is 'Types de zone CNIG (PLU et carte communale) et couleurs d''affichage';
insert into urba.ref_typezone (typezone, libelle, couleur) values
    ('U',   'Zone urbaine',                               '#E31A1C'),
    ('AUc', 'Zone à urbaniser (constructible)',           '#FF7F00'),
    ('AUs', 'Zone à urbaniser (bloquée)',                 '#FDBF6F'),
    ('A',   'Zone agricole',                              '#FFFF66'),
    ('N',   'Zone naturelle et forestière',               '#33A02C'),
    ('ZC',  'Secteur constructible (carte communale)',    '#E31A1C'),
    ('ZCa', 'Secteur constructible activités (CC)',       '#B15928'),
    ('ZnC', 'Secteur non constructible (carte communale)','#B2DF8A')
on conflict (typezone) do nothing;

-- Zonage (classe ZONE_URBA)
create table if not exists urba.zone_urba (
    id               bigint      generated always as identity primary key,
    partition        text        not null references urba.doc_urba (partition) on delete cascade,
    idurba           text,
    idzone           text,
    libelle          text        not null,      -- ex. UA, 1AUb, Ap
    libelong         text,
    typezone         text        not null,      -- voir urba.ref_typezone
    destdomi         text,                      -- destination dominante (codes CNIG)
    nomfic           text,                      -- pièce écrite du règlement
    urlfic           text,
    insee            char(5),
    datappro         date,
    datvalid         date,
    geom             geometry(MultiPolygon, 2154) not null,
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (zone-urba)',
    date_source      date,
    date_integration timestamptz not null default now()
);
comment on table urba.zone_urba is 'Zonage des documents d''urbanisme (classe ZONE_URBA)';
create index if not exists zone_urba_geom_idx      on urba.zone_urba using gist (geom);
create index if not exists zone_urba_partition_idx on urba.zone_urba (partition);

-- Prescriptions (classes PRESCRIPTION_SURF / _LIN / _PCT réunies)
create table if not exists urba.prescription (
    id               bigint      generated always as identity primary key,
    partition        text        not null references urba.doc_urba (partition) on delete cascade,
    idurba           text,
    forme            text        not null check (forme in ('surf', 'lin', 'pct')),
    libelle          text        not null,
    txt              text,
    typepsc          char(2)     not null,      -- type de prescription (nomenclature CNIG, ex. 05 = emplacement réservé)
    stypepsc         char(2),
    nomfic           text,
    urlfic           text,
    insee            char(5),
    datappro         date,
    datvalid         date,
    geom             geometry(Geometry, 2154) not null,
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (prescription)',
    date_source      date,
    date_integration timestamptz not null default now(),
    constraint prescription_geom_forme check (
        -- st_dimension plutôt que geometrytype : sinon PostGIS déduit un faux
        -- type dans geometry_columns, que lit GeoServer
        st_dimension(geom) = case forme when 'surf' then 2 when 'lin' then 1 else 0 end)
);
comment on table urba.prescription is 'Prescriptions surfaciques, linéaires et ponctuelles (classes PRESCRIPTION_*)';
create index if not exists prescription_geom_idx      on urba.prescription using gist (geom);
create index if not exists prescription_partition_idx on urba.prescription (partition);

-- Informations (classes INFO_SURF / _LIN / _PCT réunies)
create table if not exists urba.information (
    id               bigint      generated always as identity primary key,
    partition        text        not null references urba.doc_urba (partition) on delete cascade,
    idurba           text,
    forme            text        not null check (forme in ('surf', 'lin', 'pct')),
    libelle          text        not null,
    txt              text,
    typeinf          char(2)     not null,      -- type d'information (nomenclature CNIG)
    stypeinf         char(2),
    nomfic           text,
    urlfic           text,
    insee            char(5),
    datappro         date,
    datvalid         date,
    geom             geometry(Geometry, 2154) not null,
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (info)',
    date_source      date,
    date_integration timestamptz not null default now(),
    constraint information_geom_forme check (
        -- st_dimension plutôt que geometrytype : sinon PostGIS déduit un faux
        -- type dans geometry_columns, que lit GeoServer
        st_dimension(geom) = case forme when 'surf' then 2 when 'lin' then 1 else 0 end)
);
comment on table urba.information is 'Informations surfaciques, linéaires et ponctuelles (classes INFO_*)';
create index if not exists information_geom_idx      on urba.information using gist (geom);
create index if not exists information_partition_idx on urba.information (partition);

-- =============================================================================
-- SERVITUDES D'UTILITÉ PUBLIQUE (standard CNIG SUP)
-- =============================================================================

-- Libellés des catégories de SUP (nomenclature nationale), pour la fiche parcelle
create table if not exists sup.ref_categorie (
    suptype  text primary key,   -- en minuscules, comme dans sup.assiette
    libelle  text not null
);
comment on table sup.ref_categorie is 'Libellés des principales catégories de servitudes d''utilité publique';
insert into sup.ref_categorie (suptype, libelle) values
    ('a4',   'Libre passage le long des cours d''eau non domaniaux'),
    ('ac1',  'Monuments historiques (abords)'),
    ('ac2',  'Sites inscrits et classés'),
    ('ac4',  'Sites patrimoniaux remarquables'),
    ('as1',  'Protection des captages d''eau potable'),
    ('el7',  'Alignement des voies'),
    ('i3',   'Canalisations de gaz'),
    ('i4',   'Lignes électriques'),
    ('int1', 'Voisinage des cimetières'),
    ('pm1',  'Plans de prévention des risques naturels'),
    ('pm2',  'Installations classées et sites dangereux'),
    ('pt1',  'Télécommunications : protection contre les perturbations'),
    ('pt2',  'Télécommunications : protection contre les obstacles'),
    ('t1',   'Voies ferrées'),
    ('t5',   'Dégagement aéronautique'),
    ('t7',   'Aéronautique hors dégagement')
on conflict (suptype) do nothing;

-- Acte instituant la servitude (classe ACTE_SUP)
-- Les identifiants GPU ne sont uniques qu'au sein d'une partition (une même
-- idass peut exister dans les partitions 26 et 07 d'une SUP) ; la jointure
-- assiette -> acte fiable est (partition, fichier) : les conventions d'idacte
-- et d'idgen diffèrent selon les gestionnaires (AC1, A4).
create table if not exists sup.acte (
    id               bigint      generated always as identity primary key,
    partition        text        not null,      -- partition GPU de la SUP, ex. 172014607_SUP_26_AC1
    idacte           text        not null,
    idsup            text,                      -- servitude instituée, si l'identifiant suit la convention CNIG
    suptype          text        not null,      -- catégorie, en minuscules : ac1, ac4, pm1, i4, t1...
    nomact           text,                      -- intitulé de l'acte
    typeact          text,
    datedecis        date,
    datepub          date,
    fichier          text,                      -- fichier de l'acte (clé de jointure avec sup.assiette)
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (acte-sup)',
    date_source      date,
    date_integration timestamptz not null default now(),
    unique (partition, idacte)
);
comment on table sup.acte is 'Actes instituant les servitudes d''utilité publique';
create index if not exists acte_suptype_idx on sup.acte (suptype);
create index if not exists acte_fichier_idx on sup.acte (partition, fichier);

-- Assiette de la servitude (classes ASSIETTE_SUP_S / _L / _P réunies)
create table if not exists sup.assiette (
    id               bigint      generated always as identity primary key,
    partition        text        not null,
    idass            text        not null,
    idgen            text,                      -- générateur de la servitude
    idsup            text,
    suptype          text        not null,
    nomsuplitt       text,                      -- nom littéral de la servitude (ex. « Château de Rochemaure »)
    nomass           text,
    typeass          text,                      -- type d'assiette (périmètre des abords, zone de bruit...)
    fichier          text,                      -- fichier de l'acte : jointure avec sup.acte (partition, fichier)
    forme            text        not null check (forme in ('surf', 'lin', 'pct')),
    insee            char(5)[],                 -- communes touchées (calculées à l'intégration)
    geom             geometry(Geometry, 2154) not null,
    attributs        jsonb,
    source           text        not null default 'API Carto GPU (assiette-sup)',
    date_source      date,
    date_integration timestamptz not null default now(),
    unique (partition, idass)
);
comment on table sup.assiette is 'Assiettes des SUP : emprise géographique où la servitude s''applique';
create index if not exists assiette_geom_idx    on sup.assiette using gist (geom);
create index if not exists assiette_suptype_idx on sup.assiette (suptype);
create index if not exists assiette_insee_idx   on sup.assiette using gin (insee);
create index if not exists assiette_fichier_idx on sup.assiette (partition, fichier);

-- =============================================================================
-- RISQUES (Géorisques / GASPAR, zonages des DDT ; standard CNIG PPR)
-- =============================================================================

-- Procédure de PPR
create table if not exists risques.ppr (
    id_gaspar         text        primary key,  -- identifiant GASPAR de la procédure
    famille           text        not null check (famille in ('PPRN', 'PPRT', 'PPRM')),
    libelle           text        not null,
    risques           text[],                   -- ex. {Inondation, Mouvement de terrain}
    etat              text,                     -- prescrit, approuvé, appliqué par anticipation, abrogé...
    date_prescription date,
    date_approbation  date,
    insee             char(5)[]   not null,     -- communes concernées
    url_reglement     text,
    attributs         jsonb,
    source            text        not null default 'Géorisques (GASPAR)',
    date_source       date,
    date_integration  timestamptz not null default now()
);
comment on table risques.ppr is 'Procédures de plans de prévention des risques (naturels, technologiques, miniers)';
create index if not exists ppr_insee_idx on risques.ppr using gin (insee);

-- Zonage réglementaire du PPR
create table if not exists risques.zone_ppr (
    id               bigint      generated always as identity primary key,
    id_gaspar        text        not null references risques.ppr (id_gaspar) on delete cascade,
    codezone         text,                      -- code de la zone dans le règlement (ex. R1, B2)
    nomzone          text,
    typereg          text,                      -- type de réglementation (interdiction, prescription...)
    couleur_reg      text check (couleur_reg in ('rouge', 'bleu', 'violet', 'vert', 'blanc', 'autre')),
    alea             text,                      -- niveau d'aléa si fourni (faible, moyen, fort...)
    geom             geometry(MultiPolygon, 2154) not null,
    attributs        jsonb,
    source           text        not null,      -- ex. 'DDT 26 - PPRi du Rhône', URL du jeu de données
    date_source      date,
    date_integration timestamptz not null default now()
);
comment on table risques.zone_ppr is 'Zonage réglementaire des PPR (fourni par les DDT de la Drôme et de l''Ardèche)';
create index if not exists zone_ppr_geom_idx      on risques.zone_ppr using gist (geom);
create index if not exists zone_ppr_id_gaspar_idx on risques.zone_ppr (id_gaspar);

-- =============================================================================
-- CONTRÔLES QUALITÉ
-- =============================================================================
create table if not exists controle.anomalie (
    id               bigint      generated always as identity primary key,
    detecte_le       timestamptz not null default now(),
    insee            char(5),
    table_source     text        not null,      -- ex. 'urba.zone_urba'
    objet_id         text,                      -- clé de l'objet en cause
    controle         text        not null check (controle in (
                         'geometrie_invalide', 'geometrie_vide', 'champ_manquant',
                         'valeur_inconnue', 'recouvrement', 'hors_perimetre', 'autre')),
    gravite          text        not null check (gravite in ('bloquant', 'avertissement')),
    message          text        not null,
    details          jsonb,
    corrigee         boolean     not null default false
);
comment on table controle.anomalie is 'Anomalies relevées par les contrôles automatiques de l''ETL';
create index if not exists anomalie_insee_idx on controle.anomalie (insee) where not corrigee;

-- =============================================================================
-- SÉCURITÉ : RLS activée partout, aucune politique pour l'instant.
-- Les rôles de l'API (anon, authenticated) ne lisent donc rien ; l'accès en
-- lecture sera ouvert en Phase 3 via la fonction fiche_parcelle.
-- L'ETL et GeoServer se connectent avec le rôle postgres (non soumis à la RLS).
-- =============================================================================
alter table cadastre.parcelle      enable row level security;
alter table cadastre.commune       enable row level security;
alter table urba.statut_commune    enable row level security;
alter table urba.doc_urba          enable row level security;
alter table urba.ref_typezone      enable row level security;
alter table urba.zone_urba         enable row level security;
alter table urba.prescription      enable row level security;
alter table urba.information       enable row level security;
alter table sup.acte               enable row level security;
alter table sup.ref_categorie      enable row level security;
alter table sup.assiette           enable row level security;
alter table risques.ppr            enable row level security;
alter table risques.zone_ppr       enable row level security;
alter table controle.anomalie      enable row level security;

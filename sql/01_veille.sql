-- =============================================================================
-- 01_veille.sql : schéma de veille automatique des sources
-- -----------------------------------------------------------------------------
-- Principe :
--   veille/veille.py interroge chaque jour les sources (GPU, Géorisques,
--   cadastre Etalab) pour chaque commune du périmètre. Pour chaque objet suivi,
--   il calcule une empreinte des champs surveillés et la compare à l'état
--   enregistré dans veille.etat. Toute différence produit une ligne dans
--   veille.journal ; si la source le prévoit, la ligne est marquée
--   a_integrer = true, ce qui déclenche la réintégration de la commune par
--   etl/integrer.py, qui appelle ensuite veille.marquer_integre(insee).
--
-- Script idempotent : il peut être rejoué sans perte de données.
-- =============================================================================

create schema if not exists veille;
comment on schema veille is 'Veille automatique des sources de données (GPU, Géorisques, cadastre)';

-- -----------------------------------------------------------------------------
-- Périmètre : communes suivies
-- -----------------------------------------------------------------------------
create table if not exists veille.commune (
    insee         char(5)     primary key check (insee ~ '^[0-9]{2}[0-9AB][0-9]{2}$'),
    nom           text        not null,
    departement   char(2)     not null,
    actif         boolean     not null default true,
    date_ajout    timestamptz not null default now()
);
comment on table veille.commune is 'Communes du périmètre du POC, suivies par la veille et intégrées par l''ETL';

insert into veille.commune (insee, nom, departement) values
    ('26198', 'Montélimar',           '26'),
    ('26008', 'Ancône',               '26'),
    ('26085', 'Châteauneuf-du-Rhône', '26'),
    ('26339', 'Savasse',              '26'),
    ('07319', 'Le Teil',              '07'),
    ('07191', 'Rochemaure',           '07')
on conflict (insee) do nothing;

-- -----------------------------------------------------------------------------
-- Sources surveillées
-- -----------------------------------------------------------------------------
create table if not exists veille.source (
    code                   text        primary key,
    libelle                text        not null,
    theme                  text        not null check (theme in ('cadastre', 'urba', 'sup', 'risques')),
    url_modele             text,         -- {insee} et {dep} sont remplacés par veille.py
    champs_suivis          text[]      not null default '{}',  -- champs comparés d'un passage à l'autre
    declenche_integration  boolean     not null default true,  -- un changement => a_integrer = true
    actif                  boolean     not null default true,
    commentaire            text
);
comment on table  veille.source is 'Sources interrogées par la veille ; adresses et champs à ajuster après veille.py --verifier';
comment on column veille.source.url_modele is 'Modèle d''URL : {insee} = code commune, {dep} = code département';

-- Configuration vérifiée en Phase 4 (veille.py --verifier). Ce fichier fait
-- référence : le rejouer met à jour les sources (sauf la colonne actif).
insert into veille.source (code, libelle, theme, url_modele, champs_suivis, declenche_integration, commentaire) values
    ('gpu_commune',
     'GPU : statut de la commune (RNU ou document)', 'urba',
     'https://apicarto.ign.fr/api/gpu/municipality?insee={insee}',
     array['is_rnu', 'name'], true,
     'Détecte un passage au RNU ou la sortie du RNU'),
    ('gpu_document',
     'GPU : document d''urbanisme publié', 'urba',
     'https://apicarto.ign.fr/api/gpu/document?partition=DU_{insee}',
     array['id', 'du_type', 'gpu_status', 'gpu_timestamp', 'name'], true,
     'Nouvelle version publiée = gpu_timestamp ou id qui change'),
    ('gpu_sup',
     'GPU : servitudes d''utilité publique touchant la commune', 'sup',
     'https://apicarto.ign.fr/api/gpu/assiette-sup-{s|l|p} (POST, contour de la commune)',
     array['gpu_timestamp', 'nb_assiettes'], true,
     'Suivi par servitude (partition GPU) : date de publication et nombre d''assiettes'),
    ('georisques_ppr',
     'Géorisques : plans de prévention des risques (GASPAR)', 'risques',
     'https://www.georisques.gouv.fr/api/v1/gaspar/{pprn|pprt|pprm}?codeInsee={insee}',
     array['libPpr', 'dateModification', 'etatRevision'], true,
     'Le paramètre est codeInsee (code_insee est ignoré et renvoie toute la France)'),
    ('ddt_zonage_ppr',
     'DDT 26 et 07 : jeux de zonages réglementaires des PPR', 'risques',
     'https://www.data.gouv.fr/api/1/datasets/{jeu}/',
     array['last_update'], true,
     'Date de mise à jour des jeux sur data.gouv.fr (Drôme : un jeu départemental ; Ardèche : un jeu par PPR)'),
    ('cadastre_etalab',
     'Cadastre Etalab : millésime des parcelles', 'cadastre',
     'https://cadastre.data.gouv.fr/data/etalab-cadastre/latest/geojson/communes/{dep}/{insee}/cadastre-{insee}-parcelles.json.gz',
     array['millesime', 'last-modified', 'content-length'], true,
     'Requête HEAD sans téléchargement ; « latest » redirige vers le millésime daté')
on conflict (code) do update set
    libelle = excluded.libelle, theme = excluded.theme, url_modele = excluded.url_modele,
    champs_suivis = excluded.champs_suivis, declenche_integration = excluded.declenche_integration,
    commentaire = excluded.commentaire;

-- -----------------------------------------------------------------------------
-- État de référence : dernière valeur connue de chaque objet suivi
-- -----------------------------------------------------------------------------
create table if not exists veille.etat (
    source_code      text        not null references veille.source (code) on update cascade,
    insee            char(5)     not null references veille.commune (insee),
    cle              text        not null,   -- identifiant de l'objet dans la source (ex. id du document)
    empreinte        text        not null,   -- hash (sha256) des champs suivis
    valeurs          jsonb       not null,   -- valeurs des champs suivis
    premiere_vue     timestamptz not null default now(),
    derniere_verif   timestamptz not null default now(),
    dernier_changement timestamptz not null default now(),
    disparu          boolean     not null default false,  -- l'objet n'est plus renvoyé par la source
    primary key (source_code, insee, cle)
);
comment on table veille.etat is 'Dernier état connu de chaque objet suivi ; le premier passage réel l''initialise';

-- -----------------------------------------------------------------------------
-- Passages de la veille (une ligne par exécution)
-- -----------------------------------------------------------------------------
create table if not exists veille.passage (
    id               bigint      generated always as identity primary key,
    debut            timestamptz not null default now(),
    fin              timestamptz,
    declencheur      text        not null default 'manuel' check (declencheur in ('cron', 'manuel')),
    statut           text        not null default 'en_cours' check (statut in ('en_cours', 'ok', 'partiel', 'echec')),
    initialisation   boolean     not null default false,  -- premier passage : état de départ, aucun changement signalé
    nb_verifications integer     not null default 0,
    nb_changements   integer     not null default 0,
    nb_erreurs       integer     not null default 0,
    message          text
);
comment on table veille.passage is 'Historique des exécutions de veille/veille.py';

-- -----------------------------------------------------------------------------
-- Journal des changements détectés
-- -----------------------------------------------------------------------------
create table if not exists veille.journal (
    id               bigint      generated always as identity primary key,
    passage_id       bigint      not null references veille.passage (id) on delete cascade,
    detecte_le       timestamptz not null default now(),
    source_code      text        not null references veille.source (code) on update cascade,
    insee            char(5)     not null references veille.commune (insee),
    cle              text,
    evenement        text        not null check (evenement in ('nouveau', 'modifie', 'disparu', 'erreur')),
    champs_modifies  text[],
    avant            jsonb,
    apres            jsonb,
    resume           text,        -- phrase lisible affichée dans le viewer
    a_integrer       boolean     not null default false,
    integre_le       timestamptz,
    constraint journal_integration_coherente check (not (a_integrer and integre_le is not null))
);
comment on table  veille.journal is 'Changements détectés par la veille ; a_integrer = true déclenche la réintégration de la commune';
comment on column veille.journal.a_integrer is 'Vrai tant que l''ETL n''a pas réintégré la commune';

create index if not exists journal_detecte_le_idx on veille.journal (detecte_le desc);
create index if not exists journal_insee_idx      on veille.journal (insee);
create index if not exists journal_a_integrer_idx on veille.journal (insee) where a_integrer;

-- -----------------------------------------------------------------------------
-- Vues
-- -----------------------------------------------------------------------------
-- Journal des 90 derniers jours, pour le panneau « Journal de veille » du viewer
create or replace view veille.v_journal_recent
with (security_invoker = true) as
select j.id,
       j.detecte_le,
       j.insee,
       c.nom          as commune,
       s.theme,
       s.libelle      as source,
       j.evenement,
       j.resume,
       j.champs_modifies,
       j.a_integrer,
       j.integre_le
from veille.journal j
join veille.commune c on c.insee = j.insee
join veille.source  s on s.code  = j.source_code
where j.detecte_le >= now() - interval '90 days'
order by j.detecte_le desc;
comment on view veille.v_journal_recent is 'Journal de veille des 90 derniers jours (lecture publique via l''API)';

-- Communes à réintégrer, lues par etl/integrer.py
create or replace view veille.v_a_integrer
with (security_invoker = true) as
select j.insee,
       c.nom                 as commune,
       count(*)              as nb_changements,
       min(j.detecte_le)     as depuis,
       array_agg(distinct j.source_code) as sources
from veille.journal j
join veille.commune c on c.insee = j.insee
where j.a_integrer
group by j.insee, c.nom;
comment on view veille.v_a_integrer is 'Communes ayant au moins un changement en attente d''intégration';

-- -----------------------------------------------------------------------------
-- Liaison avec l'ETL : à appeler après une réintégration réussie
-- -----------------------------------------------------------------------------
create or replace function veille.marquer_integre(p_insee char(5))
returns integer
language sql
as $$
    with maj as (
        update veille.journal
           set a_integrer = false,
               integre_le = now()
         where insee = p_insee
           and a_integrer
        returning 1
    )
    select count(*)::integer from maj;
$$;
comment on function veille.marquer_integre(char) is 'Passe a_integrer à false pour une commune après réintégration ; renvoie le nombre de lignes traitées';

-- -----------------------------------------------------------------------------
-- Droits d'accès (API REST Supabase) : lecture seule publique du journal
-- -----------------------------------------------------------------------------
-- Les scripts Python se connectent avec le rôle postgres, qui n'est pas soumis
-- à la RLS. Les rôles de l'API (anon, authenticated) ne peuvent que lire.
alter table veille.commune enable row level security;
alter table veille.source  enable row level security;
alter table veille.etat    enable row level security;
alter table veille.passage enable row level security;
alter table veille.journal enable row level security;

do $$
begin
    -- Lecture publique : périmètre, sources, passages, journal (pas l'état brut)
    if not exists (select 1 from pg_policies where schemaname = 'veille' and tablename = 'commune' and policyname = 'lecture_publique') then
        create policy lecture_publique on veille.commune for select to anon, authenticated using (true);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'veille' and tablename = 'source' and policyname = 'lecture_publique') then
        create policy lecture_publique on veille.source  for select to anon, authenticated using (actif);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'veille' and tablename = 'passage' and policyname = 'lecture_publique') then
        create policy lecture_publique on veille.passage for select to anon, authenticated using (true);
    end if;
    if not exists (select 1 from pg_policies where schemaname = 'veille' and tablename = 'journal' and policyname = 'lecture_publique') then
        create policy lecture_publique on veille.journal for select to anon, authenticated using (true);
    end if;
end $$;

grant usage on schema veille to anon, authenticated;
grant select on veille.commune, veille.source, veille.passage, veille.journal,
                veille.v_journal_recent, veille.v_a_integrer
      to anon, authenticated;
revoke all on veille.etat from anon, authenticated;
revoke execute on function veille.marquer_integre(char) from public, anon, authenticated;

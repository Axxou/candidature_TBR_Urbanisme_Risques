-- =============================================================================
-- 04_diffusion.sql : couches diffusées par GeoServer (WMS)
-- -----------------------------------------------------------------------------
-- Le schéma « diffusion » ne contient que des vues prêtes à cartographier
-- (colonnes utiles aux styles, géométries typées en EPSG:2154). GeoServer s'y
-- connecte avec le rôle geoserver_lecteur, qui ne peut lire que ces vues :
-- ni les tables sources, ni la veille, ni les anomalies.
-- Les vues appartiennent à postgres (propriétaire des tables) : elles lisent
-- les tables sans être soumises à leur RLS, et n'exposent que leurs colonnes.
-- Le mot de passe du rôle est défini à part (etl/creer_lecteur_geoserver.py),
-- jamais dans un fichier versionné. Script idempotent.
-- =============================================================================

create schema if not exists diffusion;
comment on schema diffusion is 'Vues publiées en WMS par GeoServer (lecture seule)';

-- Parcelles
create or replace view diffusion.parcelle as
select idu, insee, section, numero, contenance, geom
from cadastre.parcelle;

-- Contours des communes (masque du périmètre)
create or replace view diffusion.commune as
select insee, nom, departement, geom
from cadastre.commune;

-- Zonage des PLU, avec une famille simplifiée pour le style (U, AU, A, N)
create or replace view diffusion.zone_urba as
select z.id, z.insee, z.partition, z.libelle, z.libelong, z.typezone,
       case
           when z.typezone in ('U', 'ZC', 'ZCa') then 'U'
           when z.typezone in ('AUc', 'AUs')     then 'AU'
           when z.typezone = 'A'                 then 'A'
           when z.typezone in ('N', 'ZnC')       then 'N'
           else 'autre'
       end as famille,
       z.date_source,
       z.geom
from urba.zone_urba z;

-- Assiettes surfaciques des SUP, avec le libellé de leur catégorie
create or replace view diffusion.sup_assiette as
select a.id, a.suptype, upper(a.suptype) as categorie,
       coalesce(c.libelle, upper(a.suptype)) as categorie_libelle,
       coalesce(a.nomsuplitt, a.nomass) as nom, a.typeass,
       case
           when a.suptype like 'ac%' then 'patrimoine'
           when a.suptype like 'pm%' then 'risques'
           when a.suptype like 'i%' or a.suptype like 'pt%' then 'reseaux'
           when a.suptype like 't%' then 'transports'
           else 'autre'
       end as groupe,
       a.date_source,
       st_multi(a.geom)::geometry(MultiPolygon, 2154) as geom
from sup.assiette a
left join sup.ref_categorie c using (suptype)
where a.forme = 'surf';

-- Zones réglementaires des PPR
create or replace view diffusion.zone_ppr as
select z.id, z.id_gaspar, p.libelle as ppr, array_to_string(p.risques, ', ') as risques,
       p.etat, z.codezone, z.nomzone, z.typereg, z.couleur_reg, z.date_source, z.geom
from risques.zone_ppr z
join risques.ppr p using (id_gaspar);

-- -----------------------------------------------------------------------------
-- Rôle de lecture pour GeoServer (sans mot de passe tant que le script dédié
-- ne l'a pas défini : il ne peut pas se connecter avant)
-- -----------------------------------------------------------------------------
do $$
begin
    if not exists (select 1 from pg_roles where rolname = 'geoserver_lecteur') then
        create role geoserver_lecteur nologin;
    end if;
end $$;
comment on role geoserver_lecteur is 'GeoServer : lecture des vues du schéma diffusion uniquement';

revoke all on schema diffusion from public, anon, authenticated;
grant usage on schema diffusion to geoserver_lecteur;
grant select on all tables in schema diffusion to geoserver_lecteur;
revoke all on all tables in schema diffusion from anon, authenticated;
-- PostGIS (schéma extensions) : nécessaire pour lire les géométries
grant usage on schema extensions to geoserver_lecteur;
alter role geoserver_lecteur set search_path = diffusion, extensions;
-- Garde-fous : requêtes bornées dans le temps, aucune écriture possible
alter role geoserver_lecteur set statement_timeout = '30s';
alter role geoserver_lecteur set default_transaction_read_only = on;

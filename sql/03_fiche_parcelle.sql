-- =============================================================================
-- 03_fiche_parcelle.sql : fiche parcelle exposée par l'API REST Supabase
-- -----------------------------------------------------------------------------
--   POST /rest/v1/rpc/fiche_parcelle      {"p_idu": "26198000AB0123"}   (404 si inconnue)
--   POST /rest/v1/rpc/parcelle_au_point   {"p_lon": 4.75, "p_lat": 44.55}
--
-- Sécurité : les tables restent fermées à l'API (RLS activée, aucune
-- politique). Les fonctions sont SECURITY DEFINER (exécutées avec les droits
-- de leur propriétaire), en lecture seule (STABLE), avec un search_path fixé ;
-- les rôles anon et authenticated n'ont que le droit de les exécuter.
--
-- Chaque information de la fiche porte sa source et ses dates (date de la
-- donnée chez le producteur, date d'intégration dans la base).
-- Une intersection inférieure à 2 % de la parcelle est signalée « marginale » :
-- elle provient le plus souvent d'un décalage entre le cadastre et le plan.
-- Script idempotent.
-- =============================================================================

create or replace function public.fiche_parcelle(p_idu text)
returns jsonb
language plpgsql
stable
security definer
set search_path = pg_catalog, extensions, pg_temp
as $$
declare
    p        cadastre.parcelle%rowtype;
    surface  double precision;
    fiche    jsonb;
begin
    select * into p from cadastre.parcelle where idu = upper(trim(p_idu));
    if not found then
        -- Code PGRST : PostgREST lit le statut HTTP dans « detail » (404 ici) ;
        -- un code SQL ordinaire (P0002...) serait renvoyé en erreur 500.
        raise exception using
            errcode = 'PGRST',
            message = json_build_object('code', 'parcelle_inconnue',
                          'message', format('Parcelle %s inconnue (communes du périmètre uniquement)', p_idu))::text,
            detail  = '{"status": 404, "headers": {}}';
    end if;
    surface := st_area(p.geom);

    with
    -- Zonage du PLU
    zones as (
        select z.*, r.couleur, r.libelle as libelle_type,
               st_area(st_intersection(z.geom, p.geom)) as m2
        from urba.zone_urba z
        left join urba.ref_typezone r using (typezone)
        where st_intersects(z.geom, p.geom)
    ),
    -- Prescriptions et informations : surface, longueur ou présence selon la forme
    objets as (
        select 'prescription' as nature, x.partition, x.forme, x.libelle, x.txt,
               x.typepsc as code, x.stypepsc as sous_code, x.nomfic, x.source, x.date_source,
               x.date_integration, x.geom
        from urba.prescription x where st_intersects(x.geom, p.geom)
        union all
        select 'information', x.partition, x.forme, x.libelle, x.txt,
               x.typeinf, x.stypeinf, x.nomfic, x.source, x.date_source, x.date_integration, x.geom
        from urba.information x where st_intersects(x.geom, p.geom)
    ),
    objets_mesures as (
        select o.*,
               case o.forme when 'surf' then st_area(st_intersection(o.geom, p.geom))
                            when 'lin'  then st_length(st_intersection(o.geom, p.geom)) end as mesure
        from objets o
    ),
    -- Servitudes : assiettes et actes (jointure par partition et fichier)
    servitudes as (
        select a.*, st_area(st_intersection(st_makevalid(a.geom), p.geom)) as m2
        from sup.assiette a
        where st_intersects(a.geom, p.geom)
    ),
    -- Zones réglementaires des PPR
    zones_ppr as (
        select z.*, st_area(st_intersection(z.geom, p.geom)) as m2
        from risques.zone_ppr z
        where st_intersects(z.geom, p.geom)
    )
    select jsonb_build_object(
        'parcelle', jsonb_build_object(
            'idu', p.idu,
            'insee', p.insee,
            'commune', (select nom from cadastre.commune where insee = p.insee),
            'section', p.section,
            'numero', p.numero,
            'contenance_m2', p.contenance,
            'surface_calculee_m2', round(surface::numeric),
            'source', p.source,
            'date_source', p.date_source,
            'date_integration', p.date_integration),

        'geometrie', st_asgeojson(st_transform(p.geom, 4326), 6)::jsonb,

        'urbanisme', jsonb_build_object(
            'statut', (select jsonb_build_object(
                            'rnu', s.est_rnu, 'source', s.source,
                            'date_source', s.date_source, 'date_integration', s.date_integration)
                       from urba.statut_commune s where s.insee = p.insee),
            'document', (select jsonb_build_object(
                            'type', d.typedoc, 'idurba', d.idurba,
                            'approuve_le', d.datappro, 'publie_gpu_le', d.gpu_timestamp,
                            'lien', d.urlreg, 'source', d.source,
                            'date_source', d.date_source, 'date_integration', d.date_integration)
                         from urba.doc_urba d where p.insee = any(d.insee)
                         order by d.datappro desc nulls last limit 1),
            'zones', coalesce((select jsonb_agg(jsonb_build_object(
                            'libelle', z.libelle,
                            'libelle_long', z.libelong,
                            'type', z.typezone,
                            'type_libelle', z.libelle_type,
                            'couleur', z.couleur,
                            'part_pct', round((100 * z.m2 / surface)::numeric, 1),
                            'marginale', z.m2 < 0.02 * surface,
                            'reglement', z.nomfic,
                            'source', z.source,
                            'date_source', z.date_source,
                            'date_integration', z.date_integration)
                         order by z.m2 desc)
                       from zones z where z.m2 >= 1), '[]'::jsonb),
            'prescriptions', coalesce((select jsonb_agg(jsonb_build_object(
                            'libelle', o.libelle, 'texte', o.txt, 'forme', o.forme,
                            'typepsc', o.code, 'stypepsc', o.sous_code,
                            'part_pct', case when o.forme = 'surf' then round((100 * o.mesure / surface)::numeric, 1) end,
                            'longueur_m', case when o.forme = 'lin' then round(o.mesure::numeric) end,
                            'marginale', o.forme = 'surf' and o.mesure < 0.02 * surface,
                            'piece', o.nomfic, 'source', o.source,
                            'date_source', o.date_source, 'date_integration', o.date_integration)
                         order by o.forme, o.mesure desc nulls last)
                       from objets_mesures o
                       where o.nature = 'prescription' and (o.forme = 'pct' or o.mesure >= 1)), '[]'::jsonb),
            'informations', coalesce((select jsonb_agg(jsonb_build_object(
                            'libelle', o.libelle, 'texte', o.txt, 'forme', o.forme,
                            'typeinf', o.code, 'stypeinf', o.sous_code,
                            'part_pct', case when o.forme = 'surf' then round((100 * o.mesure / surface)::numeric, 1) end,
                            'marginale', o.forme = 'surf' and o.mesure < 0.02 * surface,
                            'piece', o.nomfic, 'source', o.source,
                            'date_source', o.date_source, 'date_integration', o.date_integration)
                         order by o.forme, o.mesure desc nulls last)
                       from objets_mesures o
                       where o.nature = 'information' and (o.forme = 'pct' or o.mesure >= 1)), '[]'::jsonb)),

        'servitudes', coalesce((select jsonb_agg(jsonb_build_object(
                            'categorie', upper(s.suptype),
                            'categorie_libelle', (select c.libelle from sup.ref_categorie c
                                                  where c.suptype = s.suptype),
                            'nom', coalesce(s.nomsuplitt, s.nomass),
                            'type_assiette', s.typeass,
                            'part_pct', round((100 * s.m2 / surface)::numeric, 1),
                            'marginale', s.m2 < 0.02 * surface,
                            'actes', (select jsonb_agg(jsonb_build_object(
                                            'intitule', t.nomact, 'type', t.typeact,
                                            'date_decision', t.datedecis, 'fichier', t.fichier)
                                        order by t.datedecis)
                                      from sup.acte t
                                      where t.partition = s.partition and t.fichier = s.fichier),
                            'source', s.source,
                            'date_source', s.date_source,
                            'date_integration', s.date_integration)
                         order by s.suptype, s.m2 desc)
                       from servitudes s where s.forme <> 'surf' or s.m2 >= 1), '[]'::jsonb),

        'risques', jsonb_build_object(
            -- PPR dont une zone réglementaire touche la parcelle
            'zones_reglementaires', coalesce((select jsonb_agg(x order by x->>'id_gaspar') from (
                select jsonb_build_object(
                    'id_gaspar', r.id_gaspar,
                    'ppr', r.libelle,
                    'risques', r.risques,
                    'etat', r.etat,
                    'approuve_le', r.date_approbation,
                    'reglement', r.url_reglement,
                    'zones', jsonb_agg(jsonb_build_object(
                                 'code', z.codezone, 'nom', z.nomzone, 'couleur', z.couleur_reg,
                                 'typereg', z.typereg,
                                 'part_pct', round((100 * z.m2 / surface)::numeric, 1),
                                 'marginale', z.m2 < 0.02 * surface,
                                 'source', z.source, 'date_source', z.date_source)
                             order by z.m2 desc),
                    'source', r.source,
                    'date_source', r.date_source,
                    'date_integration', r.date_integration) as x
                from zones_ppr z join risques.ppr r using (id_gaspar)
                where z.m2 >= 1
                group by r.id_gaspar) t), '[]'::jsonb),
            -- Tous les PPR de la commune, y compris prescrits ou sans zonage publié
            'ppr_commune', coalesce((select jsonb_agg(jsonb_build_object(
                            'id_gaspar', r.id_gaspar, 'ppr', r.libelle, 'famille', r.famille,
                            'risques', r.risques, 'etat', r.etat,
                            'prescrit_le', r.date_prescription, 'approuve_le', r.date_approbation,
                            'zonage_disponible', exists (select 1 from risques.zone_ppr z
                                                         where z.id_gaspar = r.id_gaspar),
                            'parcelle_en_zone', exists (select 1 from zones_ppr z
                                                        where z.id_gaspar = r.id_gaspar and z.m2 >= 1),
                            'source', r.source, 'date_source', r.date_source)
                         order by r.date_approbation desc nulls first)
                       from risques.ppr r where p.insee = any(r.insee)), '[]'::jsonb)),

        'anomalies', coalesce((select jsonb_agg(jsonb_build_object(
                            'controle', a.controle, 'gravite', a.gravite, 'message', a.message))
                       from controle.anomalie a
                       where not a.corrigee and a.table_source = 'cadastre.parcelle'
                         and a.objet_id = p.idu), '[]'::jsonb),

        'meta', jsonb_build_object(
            'genere_le', now(),
            'avertissement', 'Démonstration, sans valeur réglementaire. Seuls les documents '
                             'officiels (PLU, actes de SUP, PPR approuvés) sont opposables.',
            'regle_marginale', 'Intersection inférieure à 2 % de la parcelle : probable décalage '
                               'entre le cadastre et le plan, à vérifier sur le document source.')
    ) into fiche;

    return fiche;
end;
$$;

comment on function public.fiche_parcelle(text) is
    'Fiche d''une parcelle : zonage, prescriptions, informations, SUP et PPR, avec sources et dates';


-- Parcelle sous un point (clic sur la carte du viewer)
create or replace function public.parcelle_au_point(p_lon double precision, p_lat double precision)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, extensions, pg_temp
as $$
    select jsonb_build_object(
        'idu', p.idu,
        'insee', p.insee,
        'geometrie', st_asgeojson(st_transform(p.geom, 4326), 6)::jsonb)
    from cadastre.parcelle p
    where st_intersects(p.geom, st_transform(st_setsrid(st_makepoint(p_lon, p_lat), 4326), 2154))
    limit 1;
$$;

comment on function public.parcelle_au_point(double precision, double precision) is
    'Identifiant et contour de la parcelle contenant un point WGS84 (null hors périmètre)';


-- Droits : exécution seule pour les rôles de l'API
revoke all on function public.fiche_parcelle(text) from public;
revoke all on function public.parcelle_au_point(double precision, double precision) from public;
grant execute on function public.fiche_parcelle(text) to anon, authenticated;
grant execute on function public.parcelle_au_point(double precision, double precision) to anon, authenticated;

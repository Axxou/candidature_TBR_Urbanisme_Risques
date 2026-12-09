-- =============================================================================
-- 05_viewer.sql : fonctions de l'API REST utilisées par le viewer Leaflet
-- -----------------------------------------------------------------------------
--   POST /rest/v1/rpc/perimetre        {}                     contours des communes + masque
--   POST /rest/v1/rpc/journal_veille   {"p_insee": "07319"}   (p_insee facultatif)
--
-- Le schéma veille n'est pas exposé par l'API : ces fonctions SECURITY DEFINER
-- en lecture seule (STABLE, search_path fixé) renvoient uniquement ce que le
-- viewer affiche. Les rôles anon et authenticated n'ont que le droit de les
-- exécuter. Script idempotent.
-- =============================================================================

-- Contours des 6 communes (simplifiés à 10 m) et leur union, pour le masque
create or replace function public.perimetre()
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, extensions, pg_temp
as $$
    select jsonb_build_object(
        'type', 'FeatureCollection',
        'features', coalesce(jsonb_agg(jsonb_build_object(
            'type', 'Feature',
            'properties', jsonb_build_object(
                'insee', c.insee, 'nom', c.nom, 'departement', c.departement,
                'source', c.source, 'date_source', c.date_source),
            'geometry', st_asgeojson(st_transform(st_simplifypreservetopology(c.geom, 10), 4326), 6)::jsonb)
            order by c.nom), '[]'::jsonb),
        'union', (select st_asgeojson(st_transform(st_simplifypreservetopology(st_union(geom), 10), 4326), 6)::jsonb
                  from cadastre.commune))
    from cadastre.commune c;
$$;

comment on function public.perimetre() is
    'Contours des communes du périmètre (WGS84, simplifiés à 10 m) et leur union (masque du viewer)';


-- Journal de veille (90 jours) et derniers passages, filtrable par commune
create or replace function public.journal_veille(p_insee text default null)
returns jsonb
language sql
stable
security definer
set search_path = pg_catalog, extensions, pg_temp
as $$
    select jsonb_build_object(
        'communes', (select jsonb_agg(jsonb_build_object('insee', c.insee, 'nom', c.nom) order by c.nom)
                     from veille.commune c),
        'passages', coalesce((select jsonb_agg(to_jsonb(p) order by p.debut desc) from (
                         select id, debut, fin, declencheur, statut, initialisation,
                                nb_verifications, nb_changements, nb_erreurs, message
                         from veille.passage order by debut desc limit 10) p), '[]'::jsonb),
        'a_integrer', (select count(*) from veille.journal j
                       where j.a_integrer and (p_insee is null or j.insee = p_insee)),
        'journal', coalesce((select jsonb_agg(jsonb_build_object(
                         'id', v.id, 'detecte_le', v.detecte_le, 'insee', v.insee,
                         'commune', v.commune, 'theme', v.theme, 'source', v.source,
                         'evenement', v.evenement, 'resume', v.resume,
                         'champs_modifies', v.champs_modifies,
                         'a_integrer', v.a_integrer, 'integre_le', v.integre_le)
                         order by v.detecte_le desc)
                       from veille.v_journal_recent v
                       where p_insee is null or v.insee = p_insee), '[]'::jsonb));
$$;

comment on function public.journal_veille(text) is
    'Journal de veille des 90 derniers jours (filtre facultatif par code INSEE) et 10 derniers passages';


revoke all on function public.perimetre() from public;
revoke all on function public.journal_veille(text) from public;
grant execute on function public.perimetre() to anon, authenticated;
grant execute on function public.journal_veille(text) to anon, authenticated;

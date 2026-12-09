-- =============================================================================
-- 00_schemas.sql : extension PostGIS et schémas thématiques
-- Ordre d'exécution : 00_schemas.sql -> 01_veille.sql -> 02_tables.sql
-- Script idempotent.
-- =============================================================================

create extension if not exists postgis;

create schema if not exists cadastre;
comment on schema cadastre is 'Parcelles cadastrales (cadastre Etalab)';

create schema if not exists urba;
comment on schema urba is 'Documents d''urbanisme au standard CNIG (PLU, PLUi, CC, PSMV) issus du GPU';

create schema if not exists sup;
comment on schema sup is 'Servitudes d''utilité publique au standard CNIG, issues du GPU';

create schema if not exists risques;
comment on schema risques is 'Plans de prévention des risques (Géorisques, DDT 26 et 07)';

create schema if not exists veille;
comment on schema veille is 'Veille automatique des sources de données (GPU, Géorisques, cadastre)';

create schema if not exists controle;
comment on schema controle is 'Contrôles qualité automatiques réalisés à l''intégration';

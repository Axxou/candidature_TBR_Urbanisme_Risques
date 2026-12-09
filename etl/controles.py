"""Contrôles qualité automatiques -> controle.anomalie.

Usage :  python etl/controles.py

Les contrôles portent toujours sur tout le périmètre (quelques secondes) :
les SUP et les PPR sont partagés entre communes. Chaque passage remplace les
anomalies non corrigées, de sorte que la table décrit l'état actuel.
Les géométries invalides sont réparées en place (ST_MakeValid, en ne gardant
que les composantes de la bonne dimension) ; le motif et l'effet de la
réparation sont conservés dans l'anomalie, qui n'est effacée que lorsque la
donnée d'origine est rechargée (sinon la trace de la réparation serait perdue).
Une anomalie « bloquante » signifie que la fiche parcelle serait fausse ou
incomplète.
"""
import argparse

from commun import connexion

# Tables à géométrie : (table, colonne identifiant, expression insee, dimension, libellé)
# dimension : 3 = polygones, ou une expression selon la colonne forme
GEOMETRIES = [
    ("cadastre.parcelle", "idu",       "insee",   "3", "idu"),
    ("urba.zone_urba",    "id::text",  "insee",   "3", "partition || ' ' || libelle"),
    ("urba.prescription", "id::text",  "insee",   "case forme when 'surf' then 3 when 'lin' then 2 else 1 end",
     "partition || ' ' || libelle"),
    ("urba.information",  "id::text",  "insee",   "case forme when 'surf' then 3 when 'lin' then 2 else 1 end",
     "partition || ' ' || libelle"),
    ("sup.assiette",      "partition || '/' || idass",
     "case when cardinality(insee) = 1 then insee[1] end",
     "case forme when 'surf' then 3 when 'lin' then 2 else 1 end", "suptype || ' ' || coalesce(nomsuplitt, nomass, '')"),
    ("risques.zone_ppr",  "id::text",  "null::char(5)", "3", "id_gaspar || ' ' || coalesce(codezone, '?')"),
]

# Filtre de périmètre : %(insee)s nul = tout le périmètre
DANS = "(%(insee)s::char(5) is null or {col} = %(insee)s)"


def reparer_geometries(conn, insee) -> int:
    n = 0
    for table, ident, ins, dim, lib in GEOMETRIES:
        portee = DANS.format(col=ins) if ins != "null::char(5)" else "true"
        if table in ("sup.assiette",):
            portee = "(%(insee)s::char(5) is null or %(insee)s = any(insee))"
        n += conn.execute(f"""
            insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message, details)
            select {ins}, '{table}', {ident}, 'geometrie_invalide',
                   case when st_isempty(r.g) then 'bloquant' else 'avertissement' end,
                   {lib} || ' : ' || st_isvalidreason(t.geom)
                     || case when st_isempty(r.g) then ' (réparation impossible)' else ' (réparée)' end,
                   jsonb_build_object('raison', st_isvalidreason(t.geom),
                                      'surface_avant_m2', round(st_area(t.geom)::numeric, 1),
                                      'surface_apres_m2', round(st_area(r.g)::numeric, 1))
            from {table} t
            cross join lateral (select st_collectionextract(st_makevalid(t.geom), {dim}) g) r
            where not st_isvalid(t.geom) and {portee}""", {"insee": insee}).rowcount
        conn.execute(f"""
            update {table} set geom = st_collectionextract(st_makevalid(geom), {dim})
            where not st_isvalid(geom)
              and not st_isempty(st_collectionextract(st_makevalid(geom), {dim}))
              and {portee}""", {"insee": insee})
    return n


# Contrôles attributaires et de cohérence : (code, requête INSERT ... SELECT)
CONTROLES = {
    "type_zone_inconnu": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select z.insee, 'urba.zone_urba', z.id::text, 'valeur_inconnue', 'bloquant',
               z.partition || ' ' || z.libelle || ' : typezone « ' || z.typezone || ' » hors nomenclature'
        from urba.zone_urba z left join urba.ref_typezone r using (typezone)
        where r.typezone is null and {dans_z}""",
    "libelles_et_codes": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select insee, 'urba.zone_urba', id::text, 'champ_manquant', 'avertissement',
               partition || ' : zone sans libellé' from urba.zone_urba
        where libelle = '(sans libellé)' and {dans}
        union all
        select insee, 'urba.prescription', id::text, 'champ_manquant', 'avertissement',
               partition || ' ' || libelle || ' : typepsc absent' from urba.prescription
        where typepsc = '??' and {dans}
        union all
        select insee, 'urba.information', id::text, 'champ_manquant', 'avertissement',
               partition || ' ' || libelle || ' : typeinf absent' from urba.information
        where typeinf = '??' and {dans}""",
    "document_sans_date": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select insee[1], 'urba.doc_urba', partition, 'champ_manquant', 'avertissement',
               partition || ' : date d''approbation inconnue'
        from urba.doc_urba where datappro is null
          and (%(insee)s::char(5) is null or %(insee)s = any(insee))""",
    "parcelle_sans_contenance": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select insee, 'cadastre.parcelle', idu, 'champ_manquant', 'avertissement',
               idu || ' : contenance cadastrale absente'
        from cadastre.parcelle where contenance is null and {dans}""",
    "recouvrement_zones": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message, details)
        select a.insee, 'urba.zone_urba', a.id || ' / ' || b.id, 'recouvrement',
               case when a.typezone <> b.typezone and x.m2 > 100 then 'bloquant' else 'avertissement' end,
               a.partition || ' : ' || a.libelle || ' et ' || b.libelle || ' se recouvrent sur '
                 || round(x.m2) || ' m²',
               jsonb_build_object('surface_m2', round(x.m2::numeric, 1),
                                  'typezones', array[a.typezone, b.typezone])
        from urba.zone_urba a
        join urba.zone_urba b on a.partition = b.partition and a.id < b.id and st_intersects(a.geom, b.geom)
        cross join lateral (select st_area(st_intersection(a.geom, b.geom)) m2) x
        where x.m2 > 1 and {dans_a}""",
    "commune_sans_donnees": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select c.insee, 'cadastre.parcelle', c.insee, 'champ_manquant', 'bloquant',
               c.nom || ' : aucune parcelle en base'
        from veille.commune c
        where c.actif and {dans_c}
          and not exists (select 1 from cadastre.parcelle p where p.insee = c.insee)
        union all
        select c.insee, 'urba.zone_urba', c.insee, 'champ_manquant', 'bloquant',
               c.nom || ' : aucun zonage alors que la commune n''est pas au RNU'
        from veille.commune c join urba.statut_commune s using (insee)
        where c.actif and not s.est_rnu and {dans_c}
          and not exists (select 1 from urba.zone_urba z where z.insee = c.insee)""",
    "zone_hors_commune": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select z.insee, 'urba.zone_urba', z.id::text, 'hors_perimetre', 'avertissement',
               z.partition || ' ' || z.libelle || ' : zone hors de la commune'
        from urba.zone_urba z join cadastre.commune c on c.insee = z.insee
        where not st_intersects(z.geom, c.geom) and {dans_z}""",
    "ppr_sans_zonage": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select case when cardinality(p.insee) = 1 then p.insee[1] end, 'risques.ppr', p.id_gaspar,
               'champ_manquant', 'avertissement',
               p.libelle || ' (' || p.id_gaspar || ') : PPR ' || p.etat || ' sans zonage réglementaire disponible'
        from risques.ppr p
        where p.etat in ('approuvé', 'appliqué par anticipation')
          and not exists (select 1 from risques.zone_ppr z where z.id_gaspar = p.id_gaspar)
          and (%(insee)s::char(5) is null or %(insee)s = any(p.insee))""",
    "ppr_approuve_sans_date": """
        insert into controle.anomalie (insee, table_source, objet_id, controle, gravite, message)
        select case when cardinality(insee) = 1 then insee[1] end, 'risques.ppr', id_gaspar,
               'champ_manquant', 'avertissement', libelle || ' : approuvé sans date d''approbation'
        from risques.ppr where etat = 'approuvé' and date_approbation is null
          and (%(insee)s::char(5) is null or %(insee)s = any(insee))""",
}


def controler(conn, recharges: list[tuple[str, str | None]] = ()) -> dict:
    """Lance tous les contrôles sur le périmètre.

    recharges : données rechargées depuis la source avant ce passage, sous la
    forme (schéma, insee ou None pour tout le schéma), ex. [("urba", "26198"),
    ("sup", None)]. Leurs anomalies de géométrie sont effacées puis recalculées.
    """
    insee = None
    with conn.transaction():
        conn.execute("delete from controle.anomalie where not corrigee and controle <> 'geometrie_invalide'")
        for schema, code in recharges:
            conn.execute("""delete from controle.anomalie where not corrigee
                and controle = 'geometrie_invalide' and split_part(table_source, '.', 1) = %s
                and (%s::char(5) is null or insee = %s)""", (schema, code, code))
        resultat = {"geometrie_invalide": reparer_geometries(conn, insee)}
        for code, sql in CONTROLES.items():
            sql = sql.format(dans=DANS.format(col="insee"), dans_z=DANS.format(col="z.insee"),
                             dans_a=DANS.format(col="a.insee"), dans_c=DANS.format(col="c.insee"))
            resultat[code] = conn.execute(sql, {"insee": insee}).rowcount
    gravites = dict(conn.execute(
        "select gravite, count(*) from controle.anomalie where not corrigee group by 1").fetchall())
    return {"par_controle": resultat, "bloquant": gravites.get("bloquant", 0),
            "avertissement": gravites.get("avertissement", 0)}


def afficher(conn) -> None:
    for (message,) in conn.execute("""
            select message from controle.anomalie
            where gravite = 'bloquant' and not corrigee order by insee, table_source"""):
        print(f"  BLOQUANT  {message}")


if __name__ == "__main__":
    argparse.ArgumentParser(description=__doc__.splitlines()[0]).parse_args()
    with connexion() as conn:
        r = controler(conn)
        for code, n in r["par_controle"].items():
            print(f"{code:26} {n:>5}")
        print(f"\n{r['bloquant']} anomalie(s) bloquante(s), {r['avertissement']} avertissement(s)")
        afficher(conn)

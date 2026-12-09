"""Intégration complète : cadastre, urbanisme, SUP, PPR, puis contrôles.

Usage :  python etl/integrer.py --commune 26198
         python etl/integrer.py --tout
         python etl/integrer.py --depuis-veille    (communes signalées a_integrer par la veille)

Étapes :
  1. par commune : contour et parcelles (cadastre), document d'urbanisme (GPU) ;
  2. une fois pour tout le périmètre : SUP et PPR (partagés entre communes) ;
  3. contrôles qualité sur tout le périmètre -> controle.anomalie ;
  4. si tout a réussi : veille.marquer_integre(insee) pour chaque commune.
Code de sortie 1 si une étape échoue ou s'il reste une anomalie bloquante.
"""
import argparse
import sys
import time
import traceback

import cadastre
import controles
import risques
import sup
import urba
from commun import COMMUNES, connexion


def etape(nom: str, fonction, *args):
    """Exécute une étape, affiche sa durée ; renvoie (succès, résultat)."""
    t0 = time.perf_counter()
    try:
        resultat = fonction(*args)
        print(f"  ok      {nom:42} {time.perf_counter() - t0:5.1f} s")
        return True, resultat
    except Exception as e:  # une étape en échec n'empêche pas les autres communes
        print(f"  ÉCHEC   {nom:42} {type(e).__name__} : {e}")
        traceback.print_exc(limit=2, file=sys.stdout)
        return False, None


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    g = p.add_mutually_exclusive_group(required=True)
    g.add_argument("--commune", choices=COMMUNES, metavar="INSEE", action="append",
                   help="code INSEE (option répétable)")
    g.add_argument("--tout", action="store_true", help="les six communes")
    g.add_argument("--depuis-veille", action="store_true",
                   help="les communes ayant des changements a_integrer dans le journal de veille")
    args = p.parse_args()

    t0 = time.perf_counter()
    with connexion() as conn:
        if args.tout:
            communes = list(COMMUNES)
        elif args.depuis_veille:
            communes = [i for (i,) in conn.execute("select insee from veille.v_a_integrer order by insee")]
            if not communes:
                print("Aucune commune à réintégrer d'après la veille.")
                return 0
        else:
            communes = args.commune

        reussies, recharges = [], []
        for insee in communes:
            print(f"{insee} {COMMUNES[insee]['nom']}")
            ok_cad, _ = etape("cadastre (contour + parcelles)", cadastre.integrer, conn, insee)
            ok_urb, _ = etape("document d'urbanisme (GPU)", urba.integrer, conn, insee)
            recharges += [("cadastre", insee)] * ok_cad + [("urba", insee)] * ok_urb
            if ok_cad and ok_urb:
                reussies.append(insee)

        print("Périmètre")
        ok_sup, _ = etape("servitudes d'utilité publique (GPU)", sup.integrer, conn)
        ok_ppr, _ = etape("plans de prévention des risques", risques.integrer, conn)
        recharges += [("sup", None)] * ok_sup + [("risques", None)] * ok_ppr
        ok_ctl, r = etape("contrôles qualité", controles.controler, conn, recharges)

        tout_ok = ok_sup and ok_ppr and ok_ctl
        bloquant = r["bloquant"] if r else None
        if r:
            print(f"\nAnomalies : {r['bloquant']} bloquante(s), {r['avertissement']} avertissement(s)")
            controles.afficher(conn)

        # La veille n'est soldée que pour les communes entièrement réintégrées, sans anomalie bloquante
        if tout_ok and bloquant == 0:
            for insee in reussies:
                n = conn.execute("select veille.marquer_integre(%s)", (insee,)).fetchone()[0]
                if n:
                    print(f"Veille : {n} changement(s) soldé(s) pour {insee}")

    echecs = sorted(set(communes) - set(reussies))
    print(f"\nTerminé en {time.perf_counter() - t0:.0f} s : {len(reussies)}/{len(communes)} commune(s) "
          f"réintégrée(s)" + (f", échecs : {echecs}" if echecs else "")
          + ("" if tout_ok else " ; une étape du périmètre a échoué"))
    return 0 if (tout_ok and not echecs and bloquant == 0) else 1


if __name__ == "__main__":
    sys.exit(main())

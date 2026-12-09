"""Teste la fiche parcelle par l'API REST Supabase, comme le fera le viewer.

Usage :  python etl/tester_api.py

Nécessite dans .env : SUPABASE_ANON_KEY (clé publique « anon » ou
« publishable » du projet). SUPABASE_URL est facultatif : à défaut, il est
déduit de DATABASE_URL (utilisateur postgres.<ref-projet>).
"""
import os
import re
import sys
import time

import requests

import commun  # noqa: F401  (charge .env et les certificats système)

TESTS = {
    "zone U (Montélimar)":            "26198000ZB0618",
    "zone A (Savasse)":               "26339000ZM0076",
    "zone inondable rouge (Le Teil)": "07319000BM0190",
    "site patrimonial (Montélimar)":  "26198000AS0352",
}

url = os.getenv("SUPABASE_URL")
if not url:
    m = re.search(r"postgres\.([a-z0-9]+):", os.getenv("DATABASE_URL", ""))
    url = f"https://{m.group(1)}.supabase.co" if m else sys.exit("SUPABASE_URL absent du .env")
cle = os.getenv("SUPABASE_ANON_KEY") or sys.exit("SUPABASE_ANON_KEY absent du .env")
entetes = {"apikey": cle, "Content-Type": "application/json"}
if not cle.startswith("sb_"):            # ancienne clé JWT : aussi en Authorization
    entetes["Authorization"] = f"Bearer {cle}"

echecs = 0


def verifier(libelle: str, condition: bool, detail: str = "") -> None:
    global echecs
    echecs += not condition
    print(f"  {'OK ' if condition else 'KO '} {libelle}{(' — ' + detail) if detail else ''}")


print(f"API : {url}/rest/v1\n")
for nom, idu in TESTS.items():
    t0 = time.perf_counter()
    r = requests.post(f"{url}/rest/v1/rpc/fiche_parcelle", json={"p_idu": idu}, headers=entetes, timeout=60)
    ms = (time.perf_counter() - t0) * 1000
    print(f"{nom} : {idu}  (HTTP {r.status_code}, {ms:.0f} ms)")
    if r.status_code != 200:
        verifier("réponse 200", False, r.text[:200]); continue
    f = r.json()
    zones = f["urbanisme"]["zones"]
    verifier("zonage", bool(zones), ", ".join(f"{z['libelle']} {z['part_pct']} %" for z in zones))
    verifier("sources et dates présentes",
             all(x.get("source") and x.get("date_integration") for x in zones + f["servitudes"]))
    print(f"      SUP : {[s['categorie'] for s in f['servitudes']]} ; "
          f"PPR en zone : {[(r['ppr'], [z['couleur'] for z in r['zones']]) for r in f['risques']['zones_reglementaires']]}")

print("\nSécurité")
r = requests.get(f"{url}/rest/v1/parcelle", headers=entetes, timeout=60)
verifier("tables non exposées", r.status_code in (401, 403, 404), f"HTTP {r.status_code}")
r = requests.post(f"{url}/rest/v1/rpc/fiche_parcelle", json={"p_idu": "26198000XX9999"}, headers=entetes, timeout=60)
verifier("parcelle inconnue -> 404", r.status_code == 404, f"HTTP {r.status_code}")
r = requests.post(f"{url}/rest/v1/rpc/parcelle_au_point", json={"p_lon": 4.7509, "p_lat": 44.5581}, headers=entetes, timeout=60)
verifier("parcelle_au_point", r.status_code == 200 and r.json() and r.json().get("idu"), r.text[:80])

print(f"\n{'Tous les tests passent' if not echecs else f'{echecs} test(s) en échec'}")
sys.exit(1 if echecs else 0)

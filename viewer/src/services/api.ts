// Accès à l'API REST Supabase : chaque fonction SQL exposée a son appel typé.
import { CONFIG } from "../config";
import type { FicheParcelle, JournalVeille, ParcelleAuPoint, Perimetre } from "../types/api";

export class ErreurApi extends Error {
  constructor(fonction: string, statut: number) {
    super(`Erreur de l'API (${fonction}, HTTP ${statut})`);
    this.name = "ErreurApi";
  }
}

/** Appelle une fonction SQL ; renvoie null si l'API répond 404 (objet introuvable). */
async function rpc<T>(fonction: string, args: Record<string, unknown> = {}): Promise<T | null> {
  const reponse = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/${fonction}`, {
    method: "POST",
    headers: { apikey: CONFIG.supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(args),
  });
  if (reponse.status === 404) return null;
  if (!reponse.ok) throw new ErreurApi(fonction, reponse.status);
  return (await reponse.json()) as T;
}

async function rpcObligatoire<T>(fonction: string, args?: Record<string, unknown>): Promise<T> {
  const resultat = await rpc<T>(fonction, args);
  if (resultat === null) throw new ErreurApi(fonction, 404);
  return resultat;
}

export const api = {
  ficheParcelle: (idu: string) => rpc<FicheParcelle>("fiche_parcelle", { p_idu: idu }),

  parcelleAuPoint: (lon: number, lat: number) =>
    rpc<ParcelleAuPoint>("parcelle_au_point", { p_lon: lon, p_lat: lat }),

  perimetre: () => rpcObligatoire<Perimetre>("perimetre"),

  journalVeille: (insee: string | null) =>
    rpcObligatoire<JournalVeille>("journal_veille", { p_insee: insee }),
};

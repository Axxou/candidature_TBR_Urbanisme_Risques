// Messages communs aux vues du panneau
import { echapper } from "../utils/html";

export const rendreAttente = (message: string): string =>
  `<p class="attente">${echapper(message)}</p>`;

export const rendreErreur = (message: string): string =>
  `<p class="erreur">${echapper(message)}</p>`;

export const messageErreur = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

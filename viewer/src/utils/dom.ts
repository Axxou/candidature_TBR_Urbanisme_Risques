/** querySelector qui échoue clairement si l'élément manque dans la page */
export function element<T extends Element = HTMLElement>(selecteur: string, racine: ParentNode = document): T {
  const el = racine.querySelector<T>(selecteur);
  if (!el) throw new Error(`Élément introuvable : ${selecteur}`);
  return el;
}

/**
 * Numérote les demandes successives pour ignorer une réponse arrivée après
 * une demande plus récente (deux clics rapides sur la carte, par exemple).
 */
export class SuiviDemandes {
  private derniere = 0;

  nouvelle(): number {
    return ++this.derniere;
  }

  estPerimee(numero: number): boolean {
    return numero !== this.derniere;
  }
}

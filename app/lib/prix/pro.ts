import { formatChf } from "../format/money";

/**
 * La règle des prix de BluePoint : chaque vin a DEUX prix, choisis par Eliott dans l'app (Stock, Nouveau vin).
 * - le prix particulier est le prix de la bouteille dans Shopify ;
 * - le prix pro est un prix fixe de la liste de prix « Prix pros » (catalogue du marché B2B « Pros »),
 *   que Shopify applique tout seul aux entreprises : sur le site, au paiement et dans « Prendre une commande ».
 * Aucun prix n'est calculé à partir de l'autre : les +15 % servent seulement à PROPOSER un prix particulier.
 */

/** Écart habituel entre les deux prix : sert à proposer un prix particulier, jamais à le calculer d'office. */
export const SUGGESTED_MARKUP_PERCENT = 15;

/** Prix particulier proposé pour un prix pro (au centime) : 45.00 → 51.75. */
export function suggestedPublicCents(proCents: number): number {
  return Math.round((proCents * (100 + SUGGESTED_MARKUP_PERCENT)) / 100);
}

/** « Prix pro CHF 45.00 · particuliers CHF 51.75 » ; sans prix pro, ce que paient les pros. */
export function priceLine(publicCents: number, proCents: number | null): string {
  if (proCents === null) return `Particuliers ${formatChf(publicCents)} · pas de prix pro : les pros paient ce prix`;
  return `Prix pro ${formatChf(proCents)} · particuliers ${formatChf(publicCents)}`;
}

/** Un prix pro plus cher que le prix particulier est presque toujours une faute de frappe. `null` si tout va bien. */
export function pricePairProblem(proCents: number, publicCents: number): string | null {
  return proCents > publicCents ? "Le prix pro est plus cher que le prix particulier. Vérifiez les deux prix." : null;
}

import { useMemo } from "react";
import { searchDirectory } from "../../lib/commande/customer-directory-search";
import { mergeHits, type CustomerHit } from "../../lib/commande/customer-hits";
import { MIN_SEARCH_LENGTH } from "../../lib/commande/customers";
import { useCustomerDirectory } from "./useCustomerDirectory";
import { useServerCustomerSearch } from "./useServerCustomerSearch";

/**
 * Résultats pour le texte tapé : tout de suite dans le répertoire des clients ; tant que celui-ci n'est pas complet
 * (pas encore arrivé, illisible ou coupé), la recherche de Shopify complète la liste.
 */

const MAX_HITS = 12;

export interface CustomerHitsView {
  readonly hits: readonly CustomerHit[];
  /** Clients trouvés en plus de ceux affichés. */
  readonly more: number;
  /** Rien d'exact : ce sont des noms proches. */
  readonly approximate: boolean;
  readonly searching: boolean;
  readonly nothing: boolean;
  readonly error: string | null;
  /** Le répertoire est illisible : seule la recherche de Shopify répond. */
  readonly degraded: boolean;
}

export function useCustomerHits(term: string): CustomerHitsView {
  const directory = useCustomerDirectory();
  const local = useMemo(
    () => (directory.index === null ? null : searchDirectory(directory.index, term, MAX_HITS)),
    [directory.index, term],
  );
  const server = useServerCustomerSearch(term, !directory.complete);
  const hits = mergeHits(local?.hits ?? [], server.customers);
  const typed = term.length >= MIN_SEARCH_LENGTH;
  return {
    hits,
    more: local === null ? 0 : local.total - local.hits.length,
    approximate: local?.approximate === true,
    searching: typed && hits.length === 0 && server.pending,
    nothing: typed && hits.length === 0 && !server.pending && (local !== null || !directory.complete),
    error: server.error,
    degraded: directory.unavailable && typed,
  };
}

import { useEffect } from "react";
import { useFetcher } from "react-router";
import { MIN_SEARCH_LENGTH } from "../../lib/commande/customers";
import type { CustomerOption } from "../../lib/commande/types";
import type { CustomerSearchResult } from "../../routes/app.recherche-clients";
import { useDebouncedValue } from "../useDebouncedValue";

/**
 * Recherche chez Shopify, 300 ms après la frappe : seulement quand le répertoire des clients n'est pas complet
 * (pas encore arrivé, illisible ou coupé), pour ne jamais laisser la recherche sans réponse.
 */

const SEARCH_DELAY_MS = 300;

export interface ServerCustomerSearch {
  readonly customers: readonly CustomerOption[];
  /** La réponse pour le texte tapé n'est pas encore là. */
  readonly pending: boolean;
  readonly error: string | null;
}

export function useServerCustomerSearch(term: string, enabled: boolean): ServerCustomerSearch {
  const debounced = useDebouncedValue(term, SEARCH_DELAY_MS);
  const fetcher = useFetcher<CustomerSearchResult>();
  const { load } = fetcher;
  const active = enabled && debounced.length >= MIN_SEARCH_LENGTH;
  useEffect(() => {
    if (active) void load(`/app/recherche-clients?q=${encodeURIComponent(debounced)}`);
  }, [active, debounced, load]);
  const data = active ? fetcher.data : undefined;
  const wanted = enabled && term.length >= MIN_SEARCH_LENGTH;
  const pending = wanted && (debounced !== term || fetcher.state !== "idle" || data === undefined);
  return { customers: data?.customers ?? [], pending, error: data?.error ?? null };
}

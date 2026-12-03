import { useEffect, useMemo } from "react";
import { useFetcher } from "react-router";
import { indexDirectory, type IndexedEntry } from "../../lib/commande/customer-directory-search";
import type { CustomerDirectoryResult } from "../../routes/app.repertoire-clients";

/** Lit tous les clients quand la recherche s'ouvre, puis les prépare pour une recherche à chaque lettre. */

export interface CustomerDirectoryState {
  /** `null` tant que le répertoire n'est pas arrivé, ou s'il est illisible. */
  readonly index: readonly IndexedEntry[] | null;
  /** Tous les clients sont là : la recherche de Shopify devient inutile. */
  readonly complete: boolean;
  readonly unavailable: boolean;
}

export function useCustomerDirectory(): CustomerDirectoryState {
  const fetcher = useFetcher<CustomerDirectoryResult>();
  const { load } = fetcher;
  useEffect(() => {
    void load("/app/repertoire-clients");
  }, [load]);
  const { data } = fetcher;
  const index = useMemo(() => (data === undefined || data.error !== null ? null : indexDirectory(data.entries)), [data]);
  return {
    index,
    complete: data !== undefined && data.error === null && data.complete,
    unavailable: data !== undefined && data.error !== null,
  };
}

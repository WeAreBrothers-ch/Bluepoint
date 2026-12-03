import { useCallback, useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";
import type { CustomerGid, CustomerOption } from "../../lib/commande/types";
import { gidToNumericId } from "../../lib/shopify/ids";
import type { OrderCustomerResult } from "../../routes/app.client-commande.$id";

/** Ouvre la fiche complète d'un client choisi dans le répertoire (adresse, entreprise, dernière commande). */

export interface OpenCustomer {
  readonly open: (id: CustomerGid) => void;
  /** Client dont la fiche est en cours de lecture. */
  readonly openingId: CustomerGid | null;
  readonly error: string | null;
}

export function useOpenCustomer(onOpened: (customer: CustomerOption) => void): OpenCustomer {
  const fetcher = useFetcher<OrderCustomerResult>();
  const { load } = fetcher;
  const [requested, setRequested] = useState<CustomerGid | null>(null);
  const handled = useRef<OrderCustomerResult | undefined>(undefined);
  const idle = fetcher.state === "idle";
  const { data } = fetcher;

  useEffect(() => {
    if (!idle || data === undefined || data === handled.current) return;
    handled.current = data;
    if (data.customer !== null) onOpened(data.customer);
  }, [idle, data, onOpened]);

  const open = useCallback(
    (id: CustomerGid) => {
      setRequested(id);
      void load(`/app/client-commande/${gidToNumericId(id)}`);
    },
    [load],
  );
  return { open, openingId: idle ? null : requested, error: idle ? (data?.error ?? null) : null };
}

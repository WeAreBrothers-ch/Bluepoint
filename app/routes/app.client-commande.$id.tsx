import type { LoaderFunctionArgs, ShouldRevalidateFunction } from "react-router";
import { authenticate } from "../shopify.server";
import { loadCustomerOption } from "../lib/commande/reads.server";
import type { CustomerOption } from "../lib/commande/types";
import { logError } from "../lib/core/logger.server";
import { parseGid } from "../lib/shopify/ids";

/**
 * Fiche complète d'un client choisi dans la recherche de la commande (appelée par un fetcher, sans page) :
 * adresse, entreprises et dernière commande, relues chez Shopify au moment du choix.
 */

export interface OrderCustomerResult {
  readonly customer: CustomerOption | null;
  readonly error: string | null;
}

export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export const loader = async ({ request, params }: LoaderFunctionArgs): Promise<OrderCustomerResult> => {
  const { admin, session } = await authenticate.admin(request);
  const id = /^\d{1,20}$/.test(params.id ?? "") ? parseGid(`gid://shopify/Customer/${params.id ?? ""}`, "Customer") : null;
  if (id === null) return { customer: null, error: "Ce client est introuvable." };
  const result = await loadCustomerOption(admin, id);
  if (!result.ok) {
    logError("Fiche client de la commande illisible", result.error, { shop: session.shop });
    return { customer: null, error: "La fiche de ce client ne s’ouvre pas. Réessayez." };
  }
  return result.value === null
    ? { customer: null, error: "Ce client n’existe plus dans Shopify. Cherchez-le à nouveau." }
    : { customer: result.value, error: null };
};

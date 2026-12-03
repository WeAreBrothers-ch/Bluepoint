import type { LoaderFunctionArgs, ShouldRevalidateFunction } from "react-router";
import { authenticate } from "../shopify.server";
import type { DirectoryEntry } from "../lib/commande/customer-directory";
import { loadCustomerDirectory } from "../lib/commande/customer-directory.server";
import { logError, logInfo } from "../lib/core/logger.server";

/**
 * Répertoire des clients pour la recherche de la commande (appelé par un fetcher, sans page) : tous les clients,
 * en lignes légères, filtrés ensuite dans le navigateur à chaque lettre.
 */

export interface CustomerDirectoryResult {
  readonly entries: readonly DirectoryEntry[];
  /** Faux : le répertoire est coupé ou illisible, la recherche de Shopify complète les résultats. */
  readonly complete: boolean;
  readonly error: string | null;
}

/** Relu seulement à l'ouverture de la recherche : pas à chaque calcul de prix ni à chaque action de la page. */
export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export const loader = async ({ request }: LoaderFunctionArgs): Promise<CustomerDirectoryResult> => {
  const { admin, session } = await authenticate.admin(request);
  const started = Date.now();
  const result = await loadCustomerDirectory(admin);
  if (!result.ok) {
    logError("Répertoire des clients illisible", result.error, { shop: session.shop });
    return { entries: [], complete: false, error: "La liste des clients n’a pas pu être lue." };
  }
  const { entries, complete } = result.value;
  logInfo("Répertoire des clients lu", { shop: session.shop, clients: entries.length, complet: complete, ms: Date.now() - started });
  return { entries, complete, error: null };
};

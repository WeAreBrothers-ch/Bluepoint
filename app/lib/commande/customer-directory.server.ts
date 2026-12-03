import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { success, type Result } from "../core/result";
import { logError } from "../core/logger.server";
import type { ShopifyRequestError } from "../shopify/errors";
import { runAdminGraphql } from "../shopify/graphql.server";
import { collectPages, type Page } from "../shopify/paginate";
import {
  CUSTOMER_DIRECTORY_QUERY,
  CUSTOMER_DIRECTORY_QUERY_WITHOUT_B2B,
  DIRECTORY_MAX_CUSTOMERS,
  DIRECTORY_PAGE_SIZE,
  toDirectoryEntries,
  type CustomerDirectoryData,
  type DirectoryEntry,
  type DirectoryNode,
} from "./customer-directory";

/** Lecture du répertoire des clients, page après page (lecture seule). */

export interface CustomerDirectory {
  readonly entries: readonly DirectoryEntry[];
  /** Faux si le plafond a coupé la lecture : d'autres clients existent. */
  readonly complete: boolean;
}

/** Pauses avant de redemander une page refusée (Shopify ralentit les appels trop rapprochés). */
const RETRY_DELAYS_MS: readonly number[] = [800, 2000];

const pause = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

async function readPage(
  admin: AdminApiContext,
  query: string,
  variables: { readonly first: number; readonly after: string | null },
): Promise<Result<CustomerDirectoryData, ShopifyRequestError>> {
  let result = await runAdminGraphql<CustomerDirectoryData>(admin, query, variables);
  for (const delay of RETRY_DELAYS_MS) {
    if (result.ok) return result;
    await pause(delay);
    result = await runAdminGraphql<CustomerDirectoryData>(admin, query, variables);
  }
  return result;
}

function directoryPage(admin: AdminApiContext, query: string) {
  return async (after: string | null, first: number): Promise<Result<Page<DirectoryNode>, ShopifyRequestError>> => {
    const result = await readPage(admin, query, { first, after });
    if (!result.ok) return result;
    const { nodes, pageInfo } = result.value.customers;
    return success({ items: nodes, hasNextPage: pageInfo.hasNextPage, endCursor: pageInfo.endCursor });
  };
}

function readAll(admin: AdminApiContext, query: string) {
  return collectPages(directoryPage(admin, query), DIRECTORY_PAGE_SIZE, DIRECTORY_MAX_CUSTOMERS);
}

/** Avec les entreprises B2B ; si la boutique les refuse, nouvelle lecture sans elles. */
export async function loadCustomerDirectory(admin: AdminApiContext): Promise<Result<CustomerDirectory, ShopifyRequestError>> {
  const withB2b = await readAll(admin, CUSTOMER_DIRECTORY_QUERY);
  if (!withB2b.ok) logError("Répertoire des clients avec B2B refusé, nouvel essai sans B2B", withB2b.error);
  const pages = withB2b.ok ? withB2b : await readAll(admin, CUSTOMER_DIRECTORY_QUERY_WITHOUT_B2B);
  if (!pages.ok) return pages;
  return success({ entries: toDirectoryEntries(pages.value.items), complete: !pages.value.truncated });
}

import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { success, type Result } from "../core/result";
import { centsToMoney } from "../stock/price";
import type { ShopifyGraphqlError, ShopifyRequestError } from "../shopify/errors";
import { runAdminGraphql, runAdminMutation } from "../shopify/graphql.server";
import { collectPages, type Page } from "../shopify/paginate";
import {
  pickProPriceList,
  PRO_PRICE_CURRENCY,
  PRO_PRICE_LISTS_QUERY,
  PRO_PRICE_SAVE_MUTATION,
  PRO_PRICES_MAX,
  PRO_PRICES_PAGE_SIZE,
  PRO_PRICES_QUERY,
  toProPrices,
  type PriceListsData,
  type ProPriceNode,
  type ProPrices,
  type ProPricesData,
} from "./pro-list";

/** Lecture et écriture des prix pros dans la liste de prix Shopify des entreprises (`read_products`, `write_products`). */

export interface ProPriceBook {
  /** `null` : pas de liste de prix pros active dans Shopify (les pros paient alors le prix particulier). */
  readonly priceListId: string | null;
  readonly prices: ProPrices;
}

export async function findProPriceList(admin: AdminApiContext): Promise<Result<string | null, ShopifyRequestError>> {
  const lists = await runAdminGraphql<PriceListsData>(admin, PRO_PRICE_LISTS_QUERY);
  return lists.ok ? success(pickProPriceList(lists.value.priceLists.nodes)) : lists;
}

function pricePage(admin: AdminApiContext, priceListId: string) {
  return async (after: string | null, first: number): Promise<Result<Page<ProPriceNode>, ShopifyRequestError>> => {
    const result = await runAdminGraphql<ProPricesData>(admin, PRO_PRICES_QUERY, { id: priceListId, first, after });
    if (!result.ok) return result;
    const prices = result.value.priceList?.prices;
    if (prices === undefined) return success({ items: [], hasNextPage: false, endCursor: null });
    return success({ items: prices.nodes, hasNextPage: prices.pageInfo.hasNextPage, endCursor: prices.pageInfo.endCursor });
  };
}

/** Tous les prix pros, en une ou deux lectures. */
export async function loadProPrices(admin: AdminApiContext): Promise<Result<ProPriceBook, ShopifyRequestError>> {
  const found = await findProPriceList(admin);
  if (!found.ok) return found;
  if (found.value === null) return success({ priceListId: null, prices: new Map() });
  const pages = await collectPages(pricePage(admin, found.value), PRO_PRICES_PAGE_SIZE, PRO_PRICES_MAX);
  if (!pages.ok) return pages;
  return success({ priceListId: found.value, prices: toProPrices(pages.value.items) });
}

interface SavePayload {
  readonly userErrors: readonly { readonly field: readonly string[] | null; readonly message: string }[];
}

/** Pose (ou remplace) le prix pro fixe d'un vin. */
export async function saveProPrice(
  admin: AdminApiContext,
  priceListId: string,
  variantId: string,
  cents: number,
): Promise<Result<void, ShopifyGraphqlError>> {
  const saved = await runAdminMutation(admin, PRO_PRICE_SAVE_MUTATION, (data: { readonly priceListFixedPricesAdd: SavePayload }) => data.priceListFixedPricesAdd, {
    id: priceListId,
    prices: [{ variantId, price: { amount: centsToMoney(cents), currencyCode: PRO_PRICE_CURRENCY } }],
  });
  return saved.ok ? success(undefined) : saved;
}

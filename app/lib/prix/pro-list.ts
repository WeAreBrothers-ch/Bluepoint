import { decimalToCents } from "../commande/totals";

/**
 * La liste de prix « Prix pros » de Shopify : les prix fixes des pros, vin par vin (logique pure, testée sans Shopify).
 * Elle est rattachée au catalogue du marché B2B « Pros » (toutes les entreprises) ; on la reconnaît à ce marché,
 * pas à son nom, pour qu'un changement de nom dans Shopify ne la perde pas.
 */

/** Monnaie des prix pros (celle de la boutique). */
export const PRO_PRICE_CURRENCY = "CHF";

/** Plus que de vins en vente, par prudence ; la lecture s'arrête là. */
export const PRO_PRICES_MAX = 2000;
export const PRO_PRICES_PAGE_SIZE = 250;

export const PRO_PRICE_LISTS_QUERY = `#graphql
query ListesDePrixPros {
  priceLists(first: 25) {
    nodes {
      id
      currency
      catalog { status ... on MarketCatalog { markets(first: 5) { nodes { type status } } } }
    }
  }
}`;

export const PRO_PRICES_QUERY = `#graphql
query PrixPros($id: ID!, $first: Int!, $after: String) {
  priceList(id: $id) {
    prices(first: $first, after: $after, originType: FIXED) {
      pageInfo { hasNextPage endCursor }
      nodes { variant { id } price { amount currencyCode } }
    }
  }
}`;

export const PRO_PRICE_SAVE_MUTATION = `#graphql
mutation PrixPro($id: ID!, $prices: [PriceListPriceInput!]!) {
  priceListFixedPricesAdd(priceListId: $id, prices: $prices) {
    prices { variant { id } price { amount } }
    userErrors { field message code }
  }
}`;

export interface PriceListNode {
  readonly id: string;
  readonly currency: string;
  readonly catalog: {
    readonly status: string;
    readonly markets?: { readonly nodes: readonly { readonly type: string; readonly status: string }[] };
  } | null;
}

export interface PriceListsData {
  readonly priceLists: { readonly nodes: readonly PriceListNode[] };
}

export interface ProPriceNode {
  readonly variant: { readonly id: string } | null;
  readonly price: { readonly amount: string; readonly currencyCode: string };
}

export interface ProPricesData {
  readonly priceList: {
    readonly prices: {
      readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
      readonly nodes: readonly ProPriceNode[];
    };
  } | null;
}

/** Prix pro en centimes, par identifiant de variante. Un vin absent n'a pas de prix pro : les pros paient le prix particulier. */
export type ProPrices = ReadonlyMap<string, number>;

export const NO_PRO_PRICES: ProPrices = new Map();

function servesActiveB2bMarket(list: PriceListNode): boolean {
  const catalog = list.catalog;
  if (catalog === null || catalog.status !== "ACTIVE") return false;
  return (catalog.markets?.nodes ?? []).some((market) => market.type === "COMPANY_LOCATION" && market.status === "ACTIVE");
}

/** La liste des pros : en francs, sur un catalogue actif d'un marché B2B actif. `null` s'il n'y en a pas. */
export function pickProPriceList(lists: readonly PriceListNode[]): string | null {
  return lists.find((list) => list.currency === PRO_PRICE_CURRENCY && servesActiveB2bMarket(list))?.id ?? null;
}

/** Prix fixes → centimes ; un prix illisible ou dans une autre monnaie est ignoré (le vin n'a alors pas de prix pro). */
export function toProPrices(nodes: readonly ProPriceNode[]): ProPrices {
  const prices = new Map<string, number>();
  for (const node of nodes) {
    const cents = decimalToCents(node.price.amount);
    if (node.variant === null || cents === null || cents <= 0 || node.price.currencyCode !== PRO_PRICE_CURRENCY) continue;
    prices.set(node.variant.id, cents);
  }
  return prices;
}

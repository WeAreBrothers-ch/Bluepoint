import { describe, expect, it } from "vitest";
import { pickProPriceList, toProPrices, type PriceListNode } from "./pro-list";

function list(id: string, overrides: Partial<PriceListNode> = {}, market = { type: "COMPANY_LOCATION", status: "ACTIVE" }): PriceListNode {
  return { id, currency: "CHF", catalog: { status: "ACTIVE", markets: { nodes: [market] } }, ...overrides };
}

describe("liste de prix des pros", () => {
  it("prend la liste en francs du catalogue actif d'un marché d'entreprises actif", () => {
    const lists = [
      list("region", {}, { type: "REGION", status: "ACTIVE" }),
      list("brouillon", {}, { type: "COMPANY_LOCATION", status: "DRAFT" }),
      list("euros", { currency: "EUR" }),
      list("archivee", { catalog: { status: "ARCHIVED", markets: { nodes: [{ type: "COMPANY_LOCATION", status: "ACTIVE" }] } } }),
      list("pros"),
    ];
    expect(pickProPriceList(lists)).toBe("pros");
  });

  it("ne trouve rien sans marché d'entreprises (catalogue d'app, liste seule)", () => {
    expect(pickProPriceList([{ id: "app", currency: "CHF", catalog: { status: "ACTIVE" } }, { id: "seule", currency: "CHF", catalog: null }])).toBeNull();
    expect(pickProPriceList([])).toBeNull();
  });

  it("lit les prix fixes en centimes et ignore ce qui est illisible", () => {
    const prices = toProPrices([
      { variant: { id: "gid://shopify/ProductVariant/1" }, price: { amount: "36.52", currencyCode: "CHF" } },
      { variant: { id: "gid://shopify/ProductVariant/2" }, price: { amount: "45.0", currencyCode: "CHF" } },
      { variant: { id: "gid://shopify/ProductVariant/3" }, price: { amount: "20.00", currencyCode: "EUR" } },
      { variant: { id: "gid://shopify/ProductVariant/4" }, price: { amount: "abc", currencyCode: "CHF" } },
      { variant: { id: "gid://shopify/ProductVariant/5" }, price: { amount: "0.00", currencyCode: "CHF" } },
      { variant: null, price: { amount: "12.00", currencyCode: "CHF" } },
    ]);
    expect([...prices]).toEqual([
      ["gid://shopify/ProductVariant/1", 3652],
      ["gid://shopify/ProductVariant/2", 4500],
    ]);
  });
});

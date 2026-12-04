import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { ShopifyRequestError } from "../shopify/errors";

/** « Modifier les prix » : le prix particulier sur la bouteille, le prix pro dans la liste « Prix pros ». */

const deps = vi.hoisted(() => ({ runAdminMutation: vi.fn(), findProPriceList: vi.fn(), saveProPrice: vi.fn() }));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../shopify/graphql.server", () => ({ runAdminMutation: deps.runAdminMutation }));
vi.mock("../prix/pro-list.server", () => ({ findProPriceList: deps.findProPriceList, saveProPrice: deps.saveProPrice }));

const { handlePriceChange } = await import("./price.server");

const ADMIN = {} as AdminApiContext;
const VARIANT = "gid://shopify/ProductVariant/57547580047684";
const PRODUCT = "gid://shopify/Product/1";
const LIST = "gid://shopify/PriceList/38998737220";
/** formatChf met une espace insécable après « CHF ». */
const chf = (amount: string) => `CHF\u00A0${amount}`;

function form(proPrice: string, publicPrice: string): FormData {
  const data = new FormData();
  data.set("intent", "prix");
  data.set("variantId", VARIANT);
  data.set("productId", PRODUCT);
  data.set("proPrice", proPrice);
  data.set("publicPrice", publicPrice);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  deps.findProPriceList.mockResolvedValue(success(LIST));
  deps.runAdminMutation.mockResolvedValue(success({ productVariants: [{ id: VARIANT, price: "42.00" }], userErrors: [] }));
  deps.saveProPrice.mockResolvedValue(success(undefined));
});

describe("modifier les prix d'un vin", () => {
  it("met le prix particulier sur la bouteille et le prix pro dans la liste des pros", async () => {
    const result = await handlePriceChange(ADMIN, form("36.50", "42"));
    expect(result).toEqual({ ok: true, variantId: VARIANT, message: `C’est noté : prix pro ${chf("36.50")}, particuliers ${chf("42.00")}.` });
    expect(deps.runAdminMutation.mock.calls[0]?.[3]).toEqual({ productId: PRODUCT, variants: [{ id: VARIANT, price: "42.00" }] });
    expect(deps.saveProPrice).toHaveBeenCalledWith(ADMIN, LIST, VARIANT, 3650);
  });

  it("n'écrit rien si un prix est illisible ou si le prix pro dépasse le prix particulier", async () => {
    expect(await handlePriceChange(ADMIN, form("abc", "42"))).toMatchObject({ ok: false, message: "Prix pro : Écrivez le prix en francs, par exemple 55 ou 55.50." });
    expect(await handlePriceChange(ADMIN, form("45", "42"))).toMatchObject({ ok: false, message: "Le prix pro est plus cher que le prix particulier. Vérifiez les deux prix." });
    expect(deps.findProPriceList).not.toHaveBeenCalled();
    expect(deps.runAdminMutation).not.toHaveBeenCalled();
  });

  it("n'écrit rien sans liste « Prix pros » active, ni si Shopify ne répond pas", async () => {
    deps.findProPriceList.mockResolvedValueOnce(success(null));
    expect(await handlePriceChange(ADMIN, form("36.50", "42"))).toMatchObject({ ok: false, message: "Shopify n’a pas de liste « Prix pros » active : rien n’a été changé." });
    deps.findProPriceList.mockResolvedValueOnce(failure(new ShopifyRequestError("panne")));
    expect(await handlePriceChange(ADMIN, form("36.50", "42"))).toMatchObject({ ok: false });
    expect(deps.runAdminMutation).not.toHaveBeenCalled();
    expect(deps.saveProPrice).not.toHaveBeenCalled();
  });

  it("dit clairement quand seul le prix particulier a changé", async () => {
    deps.saveProPrice.mockResolvedValueOnce(failure(new ShopifyRequestError("panne")));
    const result = await handlePriceChange(ADMIN, form("36.50", "42"));
    expect(result).toEqual({ ok: false, variantId: VARIANT, message: `Le prix particulier est changé (${chf("42.00")}), mais pas le prix pro. Réessayez dans un instant.` });
  });

  it("ne pose pas le prix pro si le prix particulier est refusé", async () => {
    deps.runAdminMutation.mockResolvedValueOnce(failure(new ShopifyRequestError("panne")));
    expect(await handlePriceChange(ADMIN, form("36.50", "42"))).toMatchObject({ ok: false, message: "Les prix n’ont pas pu être changés. Réessayez dans un instant." });
    expect(deps.saveProPrice).not.toHaveBeenCalled();
  });
});

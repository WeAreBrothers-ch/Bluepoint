import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDE_SHOPIFY } from "../../../packages/facture-qr/src/fixtures/commande-shopify";
import { VENDEUR_EXEMPLE } from "../../../packages/facture-qr/src/fixtures/vendeur";
import { contact, NOW, ORDER, SHOP } from "../abaninja/vente-bon.test-support";
import { failure, success } from "../core/result";
import type { IsoDate } from "../metafields/definitions";
import type { ShopSettingsValues } from "../reglages/schema";

const deps = vi.hoisted(() => ({ createSaleNoteForOrder: vi.fn(), findSale: vi.fn(), ensureAbaNinjaSaleInvoice: vi.fn(), fetchOrderForInvoice: vi.fn() }));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../reglages/seller", () => ({ toInvoiceSeller: () => VENDEUR_EXEMPLE }));
vi.mock("../reglages/settings.server", () => ({ loadCompleteSettings: async () => ({ paymentTermDays: 30 }) }));
vi.mock("../abaninja/vente-bon.server", () => ({ createSaleNoteForOrder: deps.createSaleNoteForOrder }));
vi.mock("../abaninja/vente-repository.server", () => ({ findSale: deps.findSale }));
vi.mock("./shopify-order.server", () => ({ fetchOrderForInvoice: deps.fetchOrderForInvoice }));
vi.mock("./abaninja-vente.server", () => ({ ensureAbaNinjaSaleInvoice: deps.ensureAbaNinjaSaleInvoice }));

const { ensureProViaAbaNinja, proInvoiceComesFromAbaNinja } = await import("./abaninja-pro.server");

const ADMIN = {} as AdminApiContext;
const ROW = { orderId: ORDER, shop: SHOP, noteState: "cree", isTest: false };
const WITH_DISCOUNT = { ...COMMANDE_SHOPIFY, discountCodes: ["CARTE2"], currentSubtotalPriceSet: { shopMoney: { amount: "1.00", currencyCode: "CHF" } } };

function context(customerTags: string[]) {
  return {
    shop: SHOP,
    orderId: ORDER,
    source: { order: COMMANDE_SHOPIFY, contact: contact([], customerTags) },
    settings: { paymentTermDays: 30 } as ShopSettingsValues,
    deliveryDate: "2026-11-18" as IsoDate,
    issueDate: "2026-11-19" as IsoDate,
    now: NOW,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.createSaleNoteForOrder.mockResolvedValue({ kind: "cree", noteNumber: "1900" });
  deps.findSale.mockResolvedValue(success(ROW));
  deps.ensureAbaNinjaSaleInvoice.mockResolvedValue(success({ fromNote: true }));
});

describe("commande d'un pro livrée sans bon", () => {
  it("le bon se fait à la livraison, puis la facture en naît", async () => {
    expect(await ensureProViaAbaNinja(ADMIN, context(["pro"]), null)).toMatchObject({ ok: true, value: { fromNote: true } });
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalledWith(ROW, expect.anything(), null);
  });

  it("bon impossible (client pas relié) : la facture attend, jamais une facture de l'app à la place", async () => {
    deps.createSaleNoteForOrder.mockResolvedValue({ kind: "refuse", message: "Ce client n’est pas encore relié à AbaNinja." });
    const result = await ensureProViaAbaNinja(ADMIN, context(["pro"]), null);
    expect(result).toMatchObject({ ok: false, error: { code: "abaninja_echec", details: [expect.stringContaining("relié"), expect.stringContaining("Faire la facture")] } });
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
  });

  it("particulier : facture de l'app", async () => {
    expect(await ensureProViaAbaNinja(ADMIN, context([]), null)).toBeNull();
    expect(deps.createSaleNoteForOrder).not.toHaveBeenCalled();
  });
});

describe("pro qui paie avant la livraison", () => {
  it("sa facture viendra d'AbaNinja ; avec un rabais, l'app garde son reçu", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(success({ order: COMMANDE_SHOPIFY, contact: contact([], ["pro"]) }));
    expect(await proInvoiceComesFromAbaNinja(ADMIN, SHOP, ORDER)).toBe(true);
    deps.fetchOrderForInvoice.mockResolvedValue(success({ order: WITH_DISCOUNT, contact: contact([], ["pro"]) }));
    expect(await proInvoiceComesFromAbaNinja(ADMIN, SHOP, ORDER)).toBe(false);
  });

  it("commande illisible : pas de reçu par prudence", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(failure(new Error("Shopify en panne")));
    expect(await proInvoiceComesFromAbaNinja(ADMIN, SHOP, ORDER)).toBe(true);
  });
});

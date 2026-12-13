import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDE_SHOPIFY } from "../../../packages/facture-qr/src/fixtures/commande-shopify";
import { failure, success } from "../core/result";
import type { IsoDate } from "../metafields/definitions";
import type { ShopSettingsValues } from "../reglages/schema";
import { parseGid } from "../shopify/ids";
import type { InvoicePayment, PaymentTransaction } from "./order-payment";

const deps = vi.hoisted(() => ({ findSale: vi.fn(), ensureAbaNinjaSaleInvoice: vi.fn(), ensureAbaNinjaTestInvoice: vi.fn(), ensureProViaAbaNinja: vi.fn(), proPaymentOnline: vi.fn() }));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../abaninja/vente-repository.server", () => ({ findSale: deps.findSale, DIRECT_INVOICE_NOTE_STATE: "sans_bon" }));
vi.mock("../abaninja/pro-paiement.server", () => ({ proPaymentOnline: deps.proPaymentOnline }));
vi.mock("./abaninja-pro.server", () => ({ ensureProViaAbaNinja: deps.ensureProViaAbaNinja }));
vi.mock("./abaninja-vente.server", () => ({ ensureAbaNinjaSaleInvoice: deps.ensureAbaNinjaSaleInvoice }));
vi.mock("./abaninja-facture.server", () => ({ ensureAbaNinjaTestInvoice: deps.ensureAbaNinjaTestInvoice }));

const { ensureViaAbaNinja } = await import("./abaninja-route.server");

const ADMIN = {} as AdminApiContext;
const SHOP = "boutique.myshopify.com";
const ORDER = parseGid("gid://shopify/Order/1042", "Order") ?? expect.unreachable("identifiant de commande invalide");
const SALE = { shop: SHOP, orderId: ORDER, isTest: true, noteState: "cree", invoiceState: null };
const CARD: PaymentTransaction = { kind: "SALE", status: "SUCCESS", processedAt: "2026-11-10T08:15:00Z", gateway: "shopify_payments" };
const TO_PAY: InvoicePayment = { kind: "a_payer" };
const PAID: InvoicePayment = { kind: "payee", paidOn: "2026-11-10" as IsoDate };

function context(tags: readonly string[], transactions: readonly PaymentTransaction[] = []) {
  const contact = { tags, email: null, phone: null, customer: null, shippingAddress: null, billingAddress: null, fulfillments: [], displayFinancialStatus: null, transactions };
  return {
    shop: SHOP,
    orderId: ORDER,
    source: { order: COMMANDE_SHOPIFY, contact },
    settings: { paymentTermDays: 30 } as ShopSettingsValues,
    deliveryDate: "2026-11-18" as IsoDate,
    issueDate: "2026-11-19" as IsoDate,
    now: new Date("2026-11-19T10:00:00Z"),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  deps.findSale.mockResolvedValue(success(SALE));
  deps.ensureAbaNinjaSaleInvoice.mockResolvedValue(success({ fromNote: true }));
  deps.ensureAbaNinjaTestInvoice.mockResolvedValue(success({ inAbaNinja: true }));
  deps.ensureProViaAbaNinja.mockResolvedValue(null);
  deps.proPaymentOnline.mockResolvedValue({ kind: "rien" });
});

describe("aiguillage d'une commande d'essai vers AbaNinja", () => {
  it("payée : la facture naît du bon, avec la date et le moyen du paiement", async () => {
    await ensureViaAbaNinja(ADMIN, context(["fictif"], [CARD]), PAID);
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalledWith(SALE, expect.anything(), { paidOn: "2026-11-10", gateway: "shopify_payments" });
  });

  it("bon refusé (rien dans AbaNinja) : facture directe, comme avant", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, noteState: "refuse" }));
    await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY);
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
    expect(deps.ensureAbaNinjaTestInvoice).toHaveBeenCalled();
  });

  it("bon à vérifier : reste sur le bon, jamais une deuxième facture à côté", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, noteState: "incertain" }));
    await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY);
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalled();
    expect(deps.ensureAbaNinjaTestInvoice).not.toHaveBeenCalled();
  });

  it("pas de bon et commande payée : la facture acquittée habituelle (null)", async () => {
    deps.findSale.mockResolvedValue(success(null));
    expect(await ensureViaAbaNinja(ADMIN, context(["fictif"], [CARD]), PAID)).toBeNull();
  });

  it("vraie commande sans ligne : facture BluePoint", async () => {
    deps.findSale.mockResolvedValue(success(null));
    expect(await ensureViaAbaNinja(ADMIN, context(["pro"]), TO_PAY)).toBeNull();
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
    expect(deps.ensureAbaNinjaTestInvoice).not.toHaveBeenCalled();
  });

  it("étiquette « fictif » retirée, ligne d'essai présente : la facture naît quand même du bon", async () => {
    await ensureViaAbaNinja(ADMIN, context(["pro"]), TO_PAY);
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalledWith(SALE, expect.anything(), null);
    expect(deps.ensureAbaNinjaTestInvoice).not.toHaveBeenCalled();
  });

  it("vraie commande d'un pro avec son bon : la facture naît du bon", async () => {
    const real = { ...SALE, isTest: false };
    deps.findSale.mockResolvedValue(success(real));
    await ensureViaAbaNinja(ADMIN, context([], [CARD]), PAID);
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalledWith(real, expect.anything(), { paidOn: "2026-11-10", gateway: "shopify_payments" });
    expect(deps.ensureProViaAbaNinja).not.toHaveBeenCalled();
  });

  it("vraie commande sans bon, ou au bon refusé : le circuit des pros décide", async () => {
    for (const row of [null, { ...SALE, isTest: false, noteState: "refuse" }]) {
      deps.findSale.mockResolvedValue(success(row));
      expect(await ensureViaAbaNinja(ADMIN, context([]), TO_PAY)).toBeNull();
    }
    expect(deps.ensureProViaAbaNinja).toHaveBeenCalledTimes(2);
    expect(deps.ensureAbaNinjaTestInvoice).not.toHaveBeenCalled();
  });

  it("particulier déjà facturé dans AbaNinja pour la comptabilité : la facture de l'app, comme avant", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, isTest: false, noteState: "sans_bon" }));
    expect(await ensureViaAbaNinja(ADMIN, context([], [CARD]), PAID)).toBeNull();
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
    expect(deps.ensureProViaAbaNinja).not.toHaveBeenCalled();
  });

  it("ligne d'une autre boutique : ignorée", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, shop: "autre.myshopify.com" }));
    await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY);
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
    expect(deps.ensureAbaNinjaTestInvoice).toHaveBeenCalled();
  });

  it("base illisible : erreur interne, rien n'est fait", async () => {
    deps.findSale.mockResolvedValue(failure(new Error("base en panne")));
    expect(await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY)).toMatchObject({ ok: false, error: { code: "erreur_interne" } });
    expect(deps.ensureAbaNinjaTestInvoice).not.toHaveBeenCalled();
  });
});

describe("vraie commande d'un pro : cas limites", () => {
  const REAL = { ...SALE, isTest: false };

  it("étiquetée « fictif » après son vrai bon : pas de vraie facture", async () => {
    deps.findSale.mockResolvedValue(success(REAL));
    expect(await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY)).toMatchObject({ ok: false, error: { code: "abaninja_echec" } });
    expect(deps.ensureAbaNinjaSaleInvoice).not.toHaveBeenCalled();
  });

  it("facture déjà née avant l'étiquette : elle se termine", async () => {
    deps.findSale.mockResolvedValue(success({ ...REAL, invoiceState: "creee" }));
    await ensureViaAbaNinja(ADMIN, context(["fictif"]), TO_PAY);
    expect(deps.ensureAbaNinjaSaleInvoice).toHaveBeenCalled();
  });

  it("payée en ligne pendant la facture : le paiement est revérifié, et son échec ne casse pas la facture", async () => {
    deps.findSale.mockResolvedValue(success(REAL));
    deps.proPaymentOnline.mockRejectedValue(new Error("panne"));
    expect(await ensureViaAbaNinja(ADMIN, context([]), TO_PAY)).toMatchObject({ ok: true });
    expect(deps.proPaymentOnline).toHaveBeenCalledWith(ADMIN, ORDER, expect.any(Date));
    deps.proPaymentOnline.mockClear();
    await ensureViaAbaNinja(ADMIN, context([], [CARD]), PAID);
    expect(deps.proPaymentOnline).not.toHaveBeenCalled();
  });
});

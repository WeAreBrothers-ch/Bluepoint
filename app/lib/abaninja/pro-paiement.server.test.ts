import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { AbaNinjaError } from "./errors";
import { contact, ORDER } from "./vente-bon.test-support";
import { INVOICE, MADE } from "./vente-conversion.test-support";

const deps = vi.hoisted(() => ({
  findSale: vi.fn(),
  claimPayment: vi.fn(),
  markPayment: vi.fn(),
  releasePayment: vi.fn(),
  findInvoiceByOrder: vi.fn(),
  getInvoice: vi.fn(),
  recordPayment: vi.fn(),
  fetchOrderForInvoice: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("./config.server", () => ({ readAbaNinjaConfig: () => ({ ok: true, value: {} }) }));
vi.mock("./vente-repository.server", () => ({
  DIRECT_INVOICE_NOTE_STATE: "sans_bon",
  findSale: deps.findSale,
  claimPayment: deps.claimPayment,
  markPayment: deps.markPayment,
  releasePayment: deps.releasePayment,
  markInvoice: vi.fn(),
}));
vi.mock("./invoices.server", () => ({ getInvoice: deps.getInvoice }));
vi.mock("./payments.server", () => ({ recordPayment: deps.recordPayment }));
vi.mock("../factures/repository.server", () => ({ findInvoiceByOrder: deps.findInvoiceByOrder }));
vi.mock("../factures/shopify-order.server", () => ({ fetchOrderForInvoice: deps.fetchOrderForInvoice }));

const { checkProPayment, proPaymentByHand, proPaymentOnline } = await import("./pro-paiement.server");

const ADMIN = {} as AdminApiContext;
const NOW = new Date("2026-12-12T10:00:00Z");
const REAL = { ...MADE, isTest: false, invoiceNumber: "R02300" };

function paidOrder(gateway: string, tags: readonly string[] = []) {
  const transactions = [{ kind: "SALE", status: "SUCCESS", gateway, processedAt: "2026-12-11T09:00:00Z" }];
  return success({ order: {}, contact: { ...contact(tags, ["pro"]), displayFinancialStatus: "PAID", transactions } });
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.findSale.mockResolvedValue(success(REAL));
  deps.claimPayment.mockResolvedValue(success(true));
  deps.markPayment.mockResolvedValue(success(REAL));
  deps.releasePayment.mockResolvedValue(success(true));
  deps.findInvoiceByOrder.mockResolvedValue({ number: "R02300", totalCents: 155_100 });
  deps.getInvoice.mockResolvedValue(success({ uuid: INVOICE, status: "sent", openAmount: 1551, dueDate: "2027-01-11" }));
  deps.recordPayment.mockResolvedValue(success(undefined));
});

describe("« Le client a payé » sur la facture AbaNinja d'un pro", () => {
  it("espèces et TWINT : inscrits avec le montant de la facture", async () => {
    expect(await proPaymentByHand(ORDER, "twint", NOW)).toContain("inscrit dans AbaNinja");
    expect(deps.recordPayment).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ documentUuid: INVOICE, amountChf: 1551, paymentType: "TWINT", paymentDate: "2026-12-12" }), expect.anything());
  });

  it("virement : jamais inscrit par l'app, le relevé bancaire s'en charge", async () => {
    expect(await proPaymentByHand(ORDER, "virement", NOW)).toContain("relevé bancaire");
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });

  it("essai, facture de l'app ou paiement déjà inscrit : rien à dire ni à faire", async () => {
    for (const row of [null, { ...REAL, isTest: true }, { ...REAL, noteState: "sans_bon" }, { ...REAL, paymentState: "inscrit" }]) {
      deps.findSale.mockResolvedValue(success(row));
      expect(await proPaymentByHand(ORDER, "cash", NOW)).toBeNull();
    }
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });

  it("déjà payée dans AbaNinja : pas de deuxième paiement", async () => {
    deps.getInvoice.mockResolvedValue(success({ uuid: INVOICE, status: "paid", openAmount: 0, dueDate: "2027-01-11" }));
    await proPaymentByHand(ORDER, "cash", NOW);
    expect(deps.recordPayment).not.toHaveBeenCalled();
    expect(deps.markPayment).toHaveBeenCalledWith(ORDER, "inscrit");
  });

  it("AbaNinja refuse : le dit, et rend la réservation", async () => {
    deps.recordPayment.mockResolvedValue(failure(new AbaNinjaError("donnees_refusees", { status: 422 })));
    expect(await proPaymentByHand(ORDER, "cash", NOW)).toContain("n’est pas dans AbaNinja");
    expect(deps.releasePayment).toHaveBeenCalledWith(ORDER);
  });
});

describe("facture d'un pro payée en ligne après la livraison", () => {
  it("carte : paiement inscrit à la date Shopify", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(paidOrder("shopify_payments"));
    expect(await proPaymentOnline(ADMIN, ORDER, NOW)).toEqual({ kind: "inscrit" });
    expect(deps.recordPayment).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ paymentDate: "2026-12-11" }), expect.anything());
  });

  it("noté à la main dans Shopify : déjà traité par le bouton, rien ici", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(paidOrder("manual"));
    expect(await proPaymentOnline(ADMIN, ORDER, NOW)).toEqual({ kind: "rien" });
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });
});

describe("« Inscrire le paiement » et « Vérifier le paiement » sur la commande", () => {
  it("paiement en ligne perdu : inscrit à la demande", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(paidOrder("shopify_payments"));
    expect(await checkProPayment(ADMIN, ORDER, NOW)).toEqual({ kind: "inscrit" });
    expect(deps.recordPayment).toHaveBeenCalledTimes(1);
  });

  it("virement ou moyen inconnu : jamais inscrit, seulement constaté", async () => {
    for (const tags of [[], ["paiement-virement"]]) {
      deps.fetchOrderForInvoice.mockResolvedValue(paidOrder("manual", tags));
      expect(await checkProPayment(ADMIN, ORDER, NOW)).toMatchObject({ kind: "echec" });
    }
    deps.getInvoice.mockResolvedValue(success({ uuid: INVOICE, status: "paid", openAmount: 0, dueDate: "2027-01-11" }));
    expect(await checkProPayment(ADMIN, ORDER, NOW)).toEqual({ kind: "inscrit" });
    expect(deps.markPayment).toHaveBeenCalledWith(ORDER, "inscrit");
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });

  it("acompte déjà noté dans AbaNinja : seul le reste part", async () => {
    deps.getInvoice.mockResolvedValue(success({ uuid: INVOICE, status: "partial", openAmount: 551, dueDate: "2027-01-11" }));
    await proPaymentByHand(ORDER, "cash", NOW);
    expect(deps.recordPayment).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ amountChf: 551 }), expect.anything());
  });
});

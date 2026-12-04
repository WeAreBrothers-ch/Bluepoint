import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { AbaNinjaError } from "./errors";
import { CreateInvoiceError } from "./invoice-errors";
import type { AbaNinjaInvoiceInput } from "./invoice-input";
import { testConfig } from "./test-support";
import type { SalePayment } from "./vente-conversion-finish.server";
import { BANK, callRecorder, INVOICE, INVOICE_BODY, RECEIVER, SALE } from "./vente-conversion.test-support";
import type { AbaNinjaSale } from "./vente-repository.server";

const deps = vi.hoisted(() => ({
  createInvoice: vi.fn(),
  markInvoiceSent: vi.fn(),
  getInvoice: vi.fn(),
  recordPayment: vi.fn(),
  markInvoice: vi.fn(),
  markPayment: vi.fn(),
  claimPayment: vi.fn(),
  releasePayment: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("./invoices.server", () => ({ createInvoice: deps.createInvoice, markInvoiceSent: deps.markInvoiceSent, getInvoice: deps.getInvoice }));
vi.mock("./payments.server", () => ({ recordPayment: deps.recordPayment }));
vi.mock("./vente-repository.server", () => ({
  markInvoice: deps.markInvoice,
  markPayment: deps.markPayment,
  claimPayment: deps.claimPayment,
  releasePayment: deps.releasePayment,
}));

const { createPrivateInvoice, finishPrivateInvoice } = await import("./prive-facture.server");

const ORDER = "gid://shopify/Order/1039";
const DIRECT: AbaNinjaSale = { ...SALE, orderId: ORDER, orderName: "#1039", isTest: false, reference: "BP-CMD-1039", noteState: "sans_bon", noteUuid: null, noteNumber: null, addressUuid: null, companyUuid: null, invoiceState: "en_cours" };
const MADE = { ...DIRECT, invoiceState: "creee", invoiceUuid: INVOICE, invoiceNumber: "R02300" };
const INPUT: AbaNinjaInvoiceInput = { ...INVOICE_BODY, receiver: RECEIVER, bankAccountUuid: BANK };
const PAYMENT: SalePayment = { amountChf: 314, paymentDate: "2026-12-01", paymentType: "DEBIT_CREDIT_CARD", info: "Commande #1039 payée sur Shopify (shopify_payments)." };

const { calls, tracked } = callRecorder();

function invoiceRead(status: string) {
  return success({ uuid: INVOICE, status, systemInvoiceNumber: "R02300", reference: "BP-CMD-1039", openAmount: status === "paid" ? 0 : 314, dueDate: "2026-12-01" });
}

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  deps.createInvoice.mockImplementation(tracked("facture", success({ uuid: INVOICE, systemInvoiceNumber: "R02300" })));
  deps.markInvoiceSent.mockImplementation(tracked("envoyee", success(undefined)));
  deps.getInvoice.mockResolvedValue(invoiceRead("sent"));
  deps.recordPayment.mockImplementation(tracked("paiement", success(undefined)));
  deps.markInvoice.mockResolvedValue(success(MADE));
  deps.markPayment.mockResolvedValue(success(MADE));
  deps.claimPayment.mockResolvedValue(success(true));
  deps.releasePayment.mockResolvedValue(success(true));
});

describe("facture payée d'un particulier dans AbaNinja", () => {
  it("crée la facture, la sort du brouillon, puis inscrit le paiement entier, sans rien envoyer au client", async () => {
    const result = await createPrivateInvoice(testConfig(), DIRECT, INPUT, PAYMENT);
    expect(result).toEqual({ ok: true, value: { uuid: INVOICE, number: "R02300" } });
    expect(calls).toEqual(["facture", "envoyee", "paiement"]);
    expect(deps.markInvoice).toHaveBeenCalledWith(ORDER, { state: "creee", invoiceUuid: INVOICE, invoiceNumber: "R02300" });
    expect(deps.recordPayment).toHaveBeenCalledWith(expect.anything(), { documentUuid: INVOICE, ...PAYMENT }, {});
    expect(deps.markPayment).toHaveBeenCalledWith(ORDER, "inscrit");
  });

  it("refus clair d'AbaNinja : la commande est rendue pour un nouvel essai, rien d'autre n'est appelé", async () => {
    const refused = new CreateInvoiceError(new AbaNinjaError("donnees_refusees", { status: 422 }), "refusee");
    deps.createInvoice.mockImplementation(tracked("facture", failure(refused)));
    const result = await createPrivateInvoice(testConfig(), DIRECT, INPUT, PAYMENT);
    expect(result).toMatchObject({ ok: false, error: { outcome: "refusee" } });
    expect(deps.markInvoice).toHaveBeenCalledWith(ORDER, { state: "refusee", errorCode: "donnees_refusees" });
    expect(calls).toEqual(["facture"]);
  });

  it("réponse perdue : la facture est à vérifier, jamais recréée ni payée", async () => {
    const lost = new CreateInvoiceError(new AbaNinjaError("indisponible", { status: 503 }), "incertaine");
    deps.createInvoice.mockImplementation(tracked("facture", failure(lost)));
    const result = await createPrivateInvoice(testConfig(), DIRECT, INPUT, PAYMENT);
    expect(result).toMatchObject({ ok: false, error: { outcome: "incertaine", details: [expect.stringContaining("BP-CMD-1039")] } });
    expect(deps.markInvoice).toHaveBeenCalledWith(ORDER, { state: "incertaine", errorCode: "indisponible" });
    expect(calls).toEqual(["facture"]);
  });

  it("restée en brouillon : le paiement attend (jamais inscrit sur un brouillon)", async () => {
    deps.markInvoiceSent.mockImplementation(tracked("envoyee", failure(new AbaNinjaError("donnees_refusees", { status: 422 }))));
    deps.getInvoice.mockResolvedValue(invoiceRead("draft"));
    const result = await createPrivateInvoice(testConfig(), DIRECT, INPUT, PAYMENT);
    expect(result).toMatchObject({ ok: false, error: { outcome: "refusee", message: expect.stringContaining("brouillon") } });
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });

  it("reprise : déjà envoyée (l'action est refusée), le paiement est inscrit quand même", async () => {
    deps.markInvoiceSent.mockImplementation(tracked("envoyee", failure(new AbaNinjaError("donnees_refusees", { status: 422 }))));
    const result = await finishPrivateInvoice(testConfig(), MADE, PAYMENT);
    expect(result).toEqual({ ok: true, value: { uuid: INVOICE, number: "R02300" } });
    expect(deps.createInvoice).not.toHaveBeenCalled();
    expect(calls).toEqual(["envoyee", "paiement"]);
  });

  it("reprise : déjà payée dans AbaNinja (à la main), aucun deuxième paiement", async () => {
    deps.getInvoice.mockResolvedValue(invoiceRead("paid"));
    const result = await finishPrivateInvoice(testConfig(), MADE, PAYMENT);
    expect(result.ok).toBe(true);
    expect(deps.recordPayment).not.toHaveBeenCalled();
    expect(deps.markPayment).toHaveBeenCalledWith(ORDER, "inscrit");
  });

  it("paiement refusé : la réservation est rendue et Eliott sait quel bouton toucher", async () => {
    deps.recordPayment.mockImplementation(tracked("paiement", failure(new AbaNinjaError("donnees_refusees", { status: 422 }))));
    const result = await finishPrivateInvoice(testConfig(), MADE, PAYMENT);
    expect(result).toMatchObject({ ok: false, error: { outcome: "refusee", details: [expect.any(String), expect.stringContaining("Faire la facture AbaNinja")] } });
    expect(deps.releasePayment).toHaveBeenCalledWith(ORDER);
  });

  it("paiement déjà en cours d'inscription : rien n'est renvoyé", async () => {
    const result = await finishPrivateInvoice(testConfig(), { ...MADE, paymentState: "incertain" }, PAYMENT);
    expect(result).toMatchObject({ ok: false, error: { outcome: "incertaine" } });
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });
});

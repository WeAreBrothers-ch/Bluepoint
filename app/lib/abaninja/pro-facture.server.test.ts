import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import type { AbaNinjaConfig } from "./config.server";
import { AbaNinjaError } from "./errors";
import { BANK, INVOICE, MADE, ORDER, PAID, PDF, request } from "./vente-conversion.test-support";

const deps = vi.hoisted(() => ({
  findQrBankAccount: vi.fn(),
  updateInvoice: vi.fn(),
  markInvoiceSent: vi.fn(),
  getInvoice: vi.fn(),
  downloadInvoicePdf: vi.fn(),
  downloadDraftInvoicePdf: vi.fn(),
  recordPayment: vi.fn(),
  markInvoice: vi.fn(),
  claimPayment: vi.fn(),
  markPayment: vi.fn(),
  releasePayment: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("./bank-accounts.server", () => ({ findQrBankAccount: deps.findQrBankAccount }));
vi.mock("./invoice-update.server", () => ({ updateInvoice: deps.updateInvoice }));
vi.mock("./invoices.server", () => ({ getInvoice: deps.getInvoice, markInvoiceSent: deps.markInvoiceSent }));
vi.mock("./pdf-download.server", () => ({ downloadInvoicePdf: deps.downloadInvoicePdf, downloadDraftInvoicePdf: deps.downloadDraftInvoicePdf }));
vi.mock("./payments.server", () => ({ recordPayment: deps.recordPayment }));
vi.mock("./vente-repository.server", () => ({
  markInvoice: deps.markInvoice,
  claimPayment: deps.claimPayment,
  markPayment: deps.markPayment,
  releasePayment: deps.releasePayment,
}));

const { finishProInvoice } = await import("./pro-facture.server");
const CONFIG = {} as AbaNinjaConfig;
const REAL = { ...MADE, isTest: false, reference: "BP-CMD-1042" };
const REFUSED = failure(new AbaNinjaError("donnees_refusees", { status: 422 }));

function invoiceRead(status: string) {
  return success({ uuid: INVOICE, systemInvoiceNumber: "R02300", status, sentStatus: null, openAmount: 1551, invoiceDate: "2026-11-20", dueDate: "2026-12-20" });
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.findQrBankAccount.mockResolvedValue(success({ uuid: BANK }));
  deps.updateInvoice.mockResolvedValue(success(undefined));
  deps.markInvoiceSent.mockResolvedValue(success(undefined));
  deps.getInvoice.mockResolvedValueOnce(invoiceRead("draft")).mockResolvedValue(invoiceRead("sent"));
  deps.downloadInvoicePdf.mockResolvedValue(success(PDF));
  deps.downloadDraftInvoicePdf.mockResolvedValue(success(PDF));
  deps.recordPayment.mockResolvedValue(success(undefined));
  deps.markInvoice.mockResolvedValue(success(REAL));
  deps.claimPayment.mockResolvedValue(success(true));
  deps.markPayment.mockResolvedValue(success(REAL));
  deps.releasePayment.mockResolvedValue(success(true));
});

describe("fin de la facture d'un pro née de son bon", () => {
  it("à payer : complétée, sortie du brouillon, puis son vrai PDF ; aucun paiement inscrit", async () => {
    const result = await finishProInvoice(CONFIG, request(null, REAL), INVOICE);
    expect(result).toMatchObject({ ok: true, value: { number: "R02300" } });
    expect(deps.updateInvoice).toHaveBeenCalledTimes(1);
    expect(deps.markInvoiceSent).toHaveBeenCalledTimes(1);
    expect(deps.recordPayment).not.toHaveBeenCalled();
    expect(deps.downloadDraftInvoicePdf).not.toHaveBeenCalled();
  });

  it("déjà payée : paiement inscrit une fois, jamais d'aperçu avec QR à payer", async () => {
    deps.downloadInvoicePdf.mockResolvedValue(REFUSED);
    const result = await finishProInvoice(CONFIG, request(PAID, REAL), INVOICE);
    expect(deps.recordPayment).toHaveBeenCalledTimes(1);
    expect(deps.downloadDraftInvoicePdf).not.toHaveBeenCalled();
    expect(result.ok).toBe(false);
  });

  it("le numéro est noté avant le paiement : un nouvel essai ne modifie plus la facture", async () => {
    deps.recordPayment.mockResolvedValue(REFUSED);
    await finishProInvoice(CONFIG, request(PAID, REAL), INVOICE);
    expect(deps.markInvoice).toHaveBeenCalledWith(ORDER, { state: "creee", invoiceUuid: INVOICE, invoiceNumber: "R02300" });
    deps.updateInvoice.mockClear();
    await finishProInvoice(CONFIG, request(PAID, { ...REAL, invoiceNumber: "R02300" }), INVOICE);
    expect(deps.updateInvoice).not.toHaveBeenCalled();
  });

  it("sortie du brouillon sans que l'app l'ait noté : reprise telle quelle, sans la modifier", async () => {
    deps.getInvoice.mockReset().mockResolvedValue(invoiceRead("sent"));
    expect(await finishProInvoice(CONFIG, request(null, REAL), INVOICE)).toMatchObject({ ok: true, value: { number: "R02300" } });
    expect(deps.updateInvoice).not.toHaveBeenCalled();
    expect(deps.markInvoiceSent).not.toHaveBeenCalled();
  });

  it("restée en brouillon : le dit, sans inscrire de paiement", async () => {
    deps.markInvoiceSent.mockResolvedValue(REFUSED);
    deps.getInvoice.mockReset().mockResolvedValue(invoiceRead("draft"));
    const result = await finishProInvoice(CONFIG, request(PAID, REAL), INVOICE);
    expect(result).toMatchObject({ ok: false, error: { message: expect.stringContaining("brouillon") } });
    expect(deps.recordPayment).not.toHaveBeenCalled();
  });
});

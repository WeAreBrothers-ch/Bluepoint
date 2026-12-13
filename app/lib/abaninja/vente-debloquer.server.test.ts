import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { AbaNinjaError } from "./errors";
import { ORDER, SHOP } from "./vente-bon.test-support";
import { NOTE, SALE } from "./vente-conversion.test-support";

const deps = vi.hoisted(() => ({ findSale: vi.fn(), releaseUnsureInvoice: vi.fn(), releaseUnsureSale: vi.fn(), getDeliveryNote: vi.fn() }));
vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("./config.server", () => ({ readAbaNinjaConfig: () => ({ ok: true, value: {} }) }));
vi.mock("./vente-repository.server", () => ({ findSale: deps.findSale }));
vi.mock("./vente-debloquer-repository.server", () => ({ releaseUnsureInvoice: deps.releaseUnsureInvoice, releaseUnsureSale: deps.releaseUnsureSale }));
vi.mock("./delivery-notes.server", () => ({ getDeliveryNote: deps.getDeliveryNote }));

const { unlockSale } = await import("./vente-debloquer.server");

const SEEN = new Date("2026-12-12T09:00:00Z");
const NOW = new Date("2026-12-12T09:31:00Z");
const REAL = { ...SALE, isTest: false, reference: "BP-CMD-1042", updatedAt: SEEN };
const UNSURE_INVOICE = { ...REAL, invoiceState: "incertaine" };

function noteIs(status: string) {
  deps.getDeliveryNote.mockResolvedValue(success({ uuid: NOTE, status, reference: REAL.reference, number: "1900", companyUuid: null }));
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.releaseUnsureInvoice.mockResolvedValue(success(true));
  deps.releaseUnsureSale.mockResolvedValue(success(true));
});

describe("« Débloquer » une commande de pro en doute", () => {
  it("facture en doute, bon pas transformé : la facture peut se refaire", async () => {
    deps.findSale.mockResolvedValue(success(UNSURE_INVOICE));
    noteIs("sent");
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: true });
    expect(deps.releaseUnsureInvoice).toHaveBeenCalledWith(ORDER, SEEN);
  });

  it("bon déjà transformé : la facture existe, rien n'est libéré", async () => {
    deps.findSale.mockResolvedValue(success(UNSURE_INVOICE));
    noteIs("converted");
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: false, message: expect.stringContaining("existe bien") });
    expect(deps.releaseUnsureInvoice).not.toHaveBeenCalled();
    expect(deps.releaseUnsureSale).not.toHaveBeenCalled();
  });

  it("état du bon inattendu : rien n'est libéré", async () => {
    deps.findSale.mockResolvedValue(success(UNSURE_INVOICE));
    noteIs("billed");
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: false, message: expect.stringContaining("billed") });
    expect(deps.releaseUnsureInvoice).not.toHaveBeenCalled();
  });

  it("AbaNinja muet : rien n'est libéré ; bon supprimé : tout se refait", async () => {
    deps.findSale.mockResolvedValue(success(UNSURE_INVOICE));
    deps.getDeliveryNote.mockResolvedValue(failure(new AbaNinjaError("indisponible")));
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: false });
    expect(deps.releaseUnsureSale).not.toHaveBeenCalled();
    deps.getDeliveryNote.mockResolvedValue(failure(new AbaNinjaError("introuvable")));
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: true });
    expect(deps.releaseUnsureSale).toHaveBeenCalledWith(ORDER, SEEN);
  });

  it("bon en doute : repris au début, mais jamais avant une demi-heure", async () => {
    deps.findSale.mockResolvedValue(success({ ...REAL, noteState: "incertain" }));
    expect(await unlockSale(SHOP, ORDER, new Date("2026-12-12T09:10:00Z"))).toMatchObject({ ok: false, message: expect.stringContaining("20") });
    expect(deps.releaseUnsureSale).not.toHaveBeenCalled();
    expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: true });
  });

  it("essai, autre boutique, facture faite ou directe : rien à débloquer", async () => {
    const rows = [null, { ...UNSURE_INVOICE, isTest: true }, { ...UNSURE_INVOICE, shop: "autre.myshopify.com" }, { ...REAL, invoiceState: "creee" }, { ...UNSURE_INVOICE, noteState: "sans_bon" }];
    for (const row of rows) {
      deps.findSale.mockResolvedValue(success(row));
      expect(await unlockSale(SHOP, ORDER, NOW)).toMatchObject({ ok: false });
    }
    expect(deps.releaseUnsureInvoice).not.toHaveBeenCalled();
    expect(deps.releaseUnsureSale).not.toHaveBeenCalled();
  });
});

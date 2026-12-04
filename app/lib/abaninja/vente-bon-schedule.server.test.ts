import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseGid } from "../shopify/ids";

const deps = vi.hoisted(() => ({
  waitUntil: vi.fn(),
  createSaleNoteForOrder: vi.fn(),
  cancelSaleNote: vi.fn(),
  ensurePrivatePaidInvoice: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
}));

vi.mock("@vercel/functions", () => ({ waitUntil: deps.waitUntil }));
vi.mock("./vente-bon.server", () => ({ createSaleNoteForOrder: deps.createSaleNoteForOrder }));
vi.mock("./vente-bon-suivi.server", () => ({ cancelSaleNote: deps.cancelSaleNote }));
vi.mock("./prive-facture-commande.server", () => ({ ensurePrivatePaidInvoice: deps.ensurePrivatePaidInvoice }));
vi.mock("../core/logger.server", () => ({ logInfo: deps.logInfo, logError: deps.logError }));

const { schedulePrivateInvoice, scheduleSaleNote, scheduleSaleNoteCancel } = await import("./vente-bon-schedule.server");

const ORDER = parseGid("gid://shopify/Order/1042", "Order") ?? expect.unreachable("identifiant de commande invalide");

async function scheduled(): Promise<void> {
  const [promise] = deps.waitUntil.mock.calls[0] ?? [];
  expect(promise).toBeInstanceOf(Promise);
  await promise;
}

beforeEach(() => vi.clearAllMocks());

describe("bon de livraison fait après la réponse au webhook", () => {
  it("confie la création à la plateforme et journalise le résultat", async () => {
    deps.createSaleNoteForOrder.mockResolvedValue({ kind: "cree", noteNumber: "L00042" });
    scheduleSaleNote({} as AdminApiContext, "test.myshopify.com", ORDER);
    await scheduled();
    expect(deps.createSaleNoteForOrder).toHaveBeenCalledWith(expect.anything(), "test.myshopify.com", ORDER);
    expect(deps.logInfo).toHaveBeenCalledWith("Bon de livraison AbaNinja à l’arrivée de la commande", { orderId: ORDER, outcome: "cree" });
  });

  it("journalise la raison d'un bon refusé", async () => {
    deps.createSaleNoteForOrder.mockResolvedValue({ kind: "refuse", message: "Rabais pas pris en charge." });
    scheduleSaleNote({} as AdminApiContext, "test.myshopify.com", ORDER);
    await scheduled();
    expect(deps.logInfo).toHaveBeenCalledWith("Bon de livraison AbaNinja à l’arrivée de la commande", { orderId: ORDER, outcome: "refuse", message: "Rabais pas pris en charge." });
  });

  it("journalise une exception sans jamais la relancer", async () => {
    deps.createSaleNoteForOrder.mockRejectedValue(new Error("panne"));
    scheduleSaleNote({} as AdminApiContext, "test.myshopify.com", ORDER);
    await expect(scheduled()).resolves.toBeUndefined();
    expect(deps.logError).toHaveBeenCalledWith("Bon de livraison AbaNinja non fait", expect.any(Error), { orderId: ORDER });
  });
});

describe("bon de livraison annulé après la réponse au webhook orders/cancelled", () => {
  it("annule le bon et journalise le résultat", async () => {
    deps.cancelSaleNote.mockResolvedValue({ kind: "fait" });
    scheduleSaleNoteCancel("test.myshopify.com", ORDER);
    await scheduled();
    expect(deps.cancelSaleNote).toHaveBeenCalledWith("test.myshopify.com", ORDER);
    expect(deps.logInfo).toHaveBeenCalledWith("Bon de livraison AbaNinja à l’annulation de la commande", { orderId: ORDER, outcome: "fait" });
  });

  it("journalise un échec ou une exception, sans jamais relancer", async () => {
    deps.cancelSaleNote.mockRejectedValue(new Error("panne"));
    scheduleSaleNoteCancel("test.myshopify.com", ORDER);
    await expect(scheduled()).resolves.toBeUndefined();
    expect(deps.logError).toHaveBeenCalledWith("Bon de livraison AbaNinja non annulé", expect.any(Error), { orderId: ORDER });
  });
});

describe("facture payée d'un particulier faite après la réponse au webhook orders/paid", () => {
  const LABEL = "Facture AbaNinja d’un particulier au paiement";

  it("journalise le numéro de la facture faite", async () => {
    deps.ensurePrivatePaidInvoice.mockResolvedValue({ kind: "faite", number: "R02300" });
    schedulePrivateInvoice({} as AdminApiContext, "test.myshopify.com", ORDER);
    await scheduled();
    expect(deps.ensurePrivatePaidInvoice).toHaveBeenCalledWith(expect.anything(), "test.myshopify.com", ORDER);
    expect(deps.logInfo).toHaveBeenCalledWith(LABEL, { orderId: ORDER, outcome: "faite", message: "R02300" });
  });

  it("journalise pourquoi une commande n'est pas concernée", async () => {
    deps.ensurePrivatePaidInvoice.mockResolvedValue({ kind: "pas_concernee", reason: "c’est la commande d’un professionnel." });
    schedulePrivateInvoice({} as AdminApiContext, "test.myshopify.com", ORDER);
    await scheduled();
    expect(deps.logInfo).toHaveBeenCalledWith(LABEL, { orderId: ORDER, outcome: "pas_concernee", message: "c’est la commande d’un professionnel." });
  });

  it("journalise une exception sans jamais la relancer", async () => {
    deps.ensurePrivatePaidInvoice.mockRejectedValue(new Error("panne"));
    schedulePrivateInvoice({} as AdminApiContext, "test.myshopify.com", ORDER);
    await expect(scheduled()).resolves.toBeUndefined();
    expect(deps.logError).toHaveBeenCalledWith("Facture AbaNinja d’un particulier non faite", expect.any(Error), { orderId: ORDER });
  });
});

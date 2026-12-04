import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { parseGid } from "../shopify/ids";
import { SaleInvoiceError } from "./vente-errors";
import { BANK, INVOICE, INVOICE_BODY, RECEIVER, SALE } from "./vente-conversion.test-support";
import type { AbaNinjaSale } from "./vente-repository.server";

const deps = vi.hoisted(() => ({
  readPrivateOrder: vi.fn(),
  planPrivateInvoice: vi.fn(),
  completeInvoice: vi.fn(),
  createPrivateInvoice: vi.fn(),
  finishPrivateInvoice: vi.fn(),
  findSale: vi.fn(),
  claimDirectInvoice: vi.fn(),
  readAbaNinjaConfig: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("./config.server", () => ({ readAbaNinjaConfig: deps.readAbaNinjaConfig }));
vi.mock("./prive-commande.server", () => ({ readPrivateOrder: deps.readPrivateOrder, planPrivateInvoice: deps.planPrivateInvoice, completeInvoice: deps.completeInvoice }));
vi.mock("./prive-facture.server", () => ({ createPrivateInvoice: deps.createPrivateInvoice, finishPrivateInvoice: deps.finishPrivateInvoice }));
vi.mock("./vente-repository.server", () => ({ DIRECT_INVOICE_NOTE_STATE: "sans_bon", findSale: deps.findSale, claimDirectInvoice: deps.claimDirectInvoice }));

const { ensurePrivatePaidInvoice } = await import("./prive-facture-commande.server");

const SHOP = "test.myshopify.com";
const ORDER = parseGid("gid://shopify/Order/1039", "Order") ?? expect.unreachable("identifiant de commande invalide");
const ADMIN = {} as AdminApiContext;
const FACTS = { orderTags: [], customerTags: [], purchasingEntityType: "Customer", financialStatus: "PAID" };
const PAYMENT = { amountChf: 314, paymentDate: "2026-12-01", paymentType: "DEBIT_CREDIT_CARD", info: "Commande #1039 payée sur Shopify." };
const PLAN = { orderName: "#1039", reference: "BP-CMD-1039", invoice: INVOICE_BODY, payment: PAYMENT };
const INPUT = { ...INVOICE_BODY, receiver: RECEIVER, bankAccountUuid: BANK };
const DIRECT: AbaNinjaSale = { ...SALE, orderId: ORDER, isTest: false, reference: "BP-CMD-1039", noteState: "sans_bon", invoiceState: "en_cours" };
const MADE: AbaNinjaSale = { ...DIRECT, invoiceState: "creee", invoiceUuid: INVOICE, invoiceNumber: "R02300" };

beforeEach(() => {
  vi.clearAllMocks();
  deps.readPrivateOrder.mockResolvedValue(success({ orderName: "#1039", facts: FACTS, link: null }));
  deps.planPrivateInvoice.mockResolvedValue(success(PLAN));
  deps.completeInvoice.mockResolvedValue(success(INPUT));
  deps.readAbaNinjaConfig.mockReturnValue(success({ token: "x", accountUuid: "y" }));
  deps.findSale.mockResolvedValue(success(null));
  deps.claimDirectInvoice.mockResolvedValue(success({ sale: DIRECT, claimed: true }));
  deps.createPrivateInvoice.mockResolvedValue(success({ uuid: INVOICE, number: "R02300" }));
  deps.finishPrivateInvoice.mockResolvedValue(success({ uuid: INVOICE, number: "R02300" }));
});

describe("facture payée d'un particulier, de la commande Shopify à AbaNinja", () => {
  it("commande payée d'un particulier : réservée, puis facturée", async () => {
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "faite", number: "R02300" });
    expect(deps.claimDirectInvoice).toHaveBeenCalledWith({ shop: SHOP, orderId: ORDER, orderName: "#1039", reference: "BP-CMD-1039", isTest: false });
    expect(deps.createPrivateInvoice).toHaveBeenCalledWith(expect.anything(), DIRECT, INPUT, PAYMENT);
  });

  it("commande d'un pro : rien n'est lu ni fait dans AbaNinja", async () => {
    deps.readPrivateOrder.mockResolvedValue(success({ orderName: "#1040", facts: { ...FACTS, customerTags: ["pro"] }, link: null }));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toMatchObject({ kind: "pas_concernee" });
    expect(deps.findSale).not.toHaveBeenCalled();
    expect(deps.createPrivateInvoice).not.toHaveBeenCalled();
  });

  it("refus avant toute réservation (rabais, fiche introuvable) : rien dans AbaNinja, rien en base", async () => {
    deps.planPrivateInvoice.mockResolvedValue(failure(new Error("La commande a un rabais : il ne passe pas encore dans AbaNinja.")));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "echec", message: "La facture AbaNinja n’est pas faite. La commande a un rabais : il ne passe pas encore dans AbaNinja." });
    deps.planPrivateInvoice.mockResolvedValue(success(PLAN));
    deps.completeInvoice.mockResolvedValue(failure(new Error("La fiche « Clients privés » (n° 1062) est introuvable dans AbaNinja.")));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toMatchObject({ kind: "echec" });
    expect(deps.claimDirectInvoice).not.toHaveBeenCalled();
  });

  it("webhook et bouton ensemble : le perdant ne crée rien", async () => {
    deps.claimDirectInvoice.mockResolvedValue(success({ sale: DIRECT, claimed: false }));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "en_cours" });
    expect(deps.createPrivateInvoice).not.toHaveBeenCalled();
  });

  it("déjà faite et payée : rien n'est refait", async () => {
    deps.findSale.mockResolvedValue(success({ ...MADE, paymentState: "inscrit" }));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "deja_faite", number: "R02300" });
    expect(deps.planPrivateInvoice).not.toHaveBeenCalled();
  });

  it("faite sans paiement : reprise, jamais une deuxième facture", async () => {
    deps.findSale.mockResolvedValue(success(MADE));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "faite", number: "R02300" });
    expect(deps.finishPrivateInvoice).toHaveBeenCalledWith(expect.anything(), { ...MADE, invoiceUuid: INVOICE }, PAYMENT);
    expect(deps.createPrivateInvoice).not.toHaveBeenCalled();
    expect(deps.claimDirectInvoice).not.toHaveBeenCalled();
  });

  it("en doute : à vérifier dans AbaNinja, jamais recréée", async () => {
    deps.findSale.mockResolvedValue(success({ ...DIRECT, invoiceState: "incertaine" }));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toMatchObject({ kind: "echec", message: expect.stringContaining("BP-CMD-1039") });
    expect(deps.claimDirectInvoice).not.toHaveBeenCalled();
  });

  it("commande qui a un bon de livraison AbaNinja : sa facture naîtra du bon", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, orderId: ORDER }));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toMatchObject({ kind: "pas_concernee" });
    expect(deps.createPrivateInvoice).not.toHaveBeenCalled();
  });

  it("échec d'AbaNinja : la raison et la marche à suivre", async () => {
    deps.createPrivateInvoice.mockResolvedValue(failure(new SaleInvoiceError("refusee", "AbaNinja a refusé la facture de cette commande.", ["Taux de TVA inconnu."])));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toEqual({ kind: "echec", message: "AbaNinja a refusé la facture de cette commande. Taux de TVA inconnu." });
  });

  it("base injoignable : rien n'est fait", async () => {
    deps.findSale.mockResolvedValue(failure(new Error("panne")));
    expect(await ensurePrivatePaidInvoice(ADMIN, SHOP, ORDER)).toMatchObject({ kind: "echec", message: expect.stringContaining("base") });
    expect(deps.createPrivateInvoice).not.toHaveBeenCalled();
  });
});

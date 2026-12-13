import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMMANDE_SHOPIFY } from "../../../packages/facture-qr/src/fixtures/commande-shopify";
import { VENDEUR_EXEMPLE } from "../../../packages/facture-qr/src/fixtures/vendeur";
import { failure, success } from "../core/result";
import type { ShopSettingsValues } from "../reglages/schema";
import { AbaNinjaError } from "./errors";
import { TEST_ACCOUNT_UUID, TEST_TOKEN } from "./test-support";
import { ADMIN, contact, NOTE, NOW, ORDER, RECEIVER, SALE, SHOP } from "./vente-bon.test-support";

const deps = vi.hoisted(() => ({
  fetchOrderForInvoice: vi.fn(),
  readAbaNinjaConfig: vi.fn(),
  findSale: vi.fn(),
  claimSale: vi.fn(),
  releaseRefusedSale: vi.fn(),
  markNote: vi.fn(),
  createAddress: vi.fn(),
  createDeliveryNote: vi.fn(),
  getDeliveryNote: vi.fn(),
  deleteCompany: vi.fn(),
  findInvoiceByOrder: vi.fn(),
  linkedReceiver: vi.fn(),
  cancelSaleNote: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../reglages/seller", () => ({ toInvoiceSeller: () => VENDEUR_EXEMPLE }));
vi.mock("../reglages/settings.server", () => ({ loadCompleteSettings: async () => ({ paymentTermDays: 30 }) as ShopSettingsValues }));
vi.mock("../factures/shopify-order.server", () => ({ fetchOrderForInvoice: deps.fetchOrderForInvoice }));
vi.mock("../factures/repository.server", () => ({ findInvoiceByOrder: deps.findInvoiceByOrder }));
vi.mock("./config.server", () => ({ readAbaNinjaConfig: deps.readAbaNinjaConfig }));
vi.mock("./vente-repository.server", () => ({
  findSale: deps.findSale,
  claimSale: deps.claimSale,
  releaseRefusedSale: deps.releaseRefusedSale,
  markNote: deps.markNote,
}));
vi.mock("./addresses.server", () => ({ createAddress: deps.createAddress }));
vi.mock("./delivery-notes.server", () => ({ createDeliveryNote: deps.createDeliveryNote, getDeliveryNote: deps.getDeliveryNote }));
vi.mock("./invoice-cleanup.server", () => ({ deleteCompany: deps.deleteCompany }));
vi.mock("./vente-bon-suivi.server", () => ({ cancelSaleNote: deps.cancelSaleNote }));
vi.mock("./prive-client.server", () => ({ linkedReceiver: deps.linkedReceiver }));

const { createSaleNoteForOrder } = await import("./vente-bon.server");
const realConfig = await vi.importActual<typeof import("./config.server")>("./config.server");
const CONFIG = realConfig.readAbaNinjaConfig({ ABANINJA_TOKEN: TEST_TOKEN, ABANINJA_ACCOUNT_UUID: TEST_ACCOUNT_UUID });

const REAL = { ...SALE, isTest: false, reference: "BP-CMD-1042" };
const LINK = JSON.stringify({ uuid: RECEIVER.companyUuid, kind: "company", number: "A0153" });

function proOrder({ link = LINK, order = COMMANDE_SHOPIFY }: { link?: string | null; order?: typeof COMMANDE_SHOPIFY } = {}) {
  const purchasingEntity = { __typename: "PurchasingCompany", company: { abaninja: link === null ? null : { value: link } } };
  deps.fetchOrderForInvoice.mockResolvedValue(success({ order, contact: { ...contact([], ["pro"]), purchasingEntity } }));
}

function ask() {
  return createSaleNoteForOrder(ADMIN, SHOP, ORDER, NOW);
}

beforeEach(() => {
  vi.resetAllMocks();
  proOrder();
  deps.readAbaNinjaConfig.mockReturnValue(CONFIG);
  deps.findSale.mockResolvedValue(success(null));
  deps.claimSale.mockResolvedValue(success({ sale: REAL, claimed: true }));
  deps.releaseRefusedSale.mockResolvedValue(success(undefined));
  deps.markNote.mockResolvedValue(success(true));
  deps.createDeliveryNote.mockResolvedValue(success({ kind: "cree", uuid: NOTE }));
  deps.getDeliveryNote.mockResolvedValue(success({ uuid: NOTE, status: "draft", reference: REAL.reference, number: "1900", companyUuid: RECEIVER.companyUuid }));
  deps.findInvoiceByOrder.mockResolvedValue(null);
  deps.linkedReceiver.mockResolvedValue(success({ receiver: RECEIVER, label: "du client" }));
});

describe("bon de livraison de la vraie commande d'un pro", () => {
  it("se fait au nom de sa fiche AbaNinja, sans la mention « essai »", async () => {
    expect(await ask()).toEqual({ kind: "cree", noteNumber: "1900" });
    expect(deps.claimSale).toHaveBeenCalledWith({ shop: SHOP, orderId: ORDER, orderName: "#1042", reference: "BP-CMD-1042", isTest: false });
    expect(deps.createDeliveryNote).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ receiver: RECEIVER, reference: "BP-CMD-1042", title: "Bon de livraison #1042" }));
    expect(deps.markNote).toHaveBeenCalledWith(ORDER, { state: "cree", noteUuid: NOTE, noteNumber: "1900", ...RECEIVER });
  });

  it("client pas relié : rien n'est réservé ni créé, l'app dit de le relier", async () => {
    proOrder({ link: null });
    expect(await ask()).toMatchObject({ kind: "refuse", message: expect.stringContaining("Clients AbaNinja") });
    expect(deps.claimSale).not.toHaveBeenCalled();
    expect(deps.createDeliveryNote).not.toHaveBeenCalled();
  });

  it("fiche disparue d'AbaNinja : refus clair, sans réservation", async () => {
    deps.linkedReceiver.mockResolvedValue(success(null));
    expect(await ask()).toMatchObject({ kind: "refuse", message: expect.stringContaining("n’existe plus") });
    expect(deps.claimSale).not.toHaveBeenCalled();
  });

  it("relié à une fiche de personne : pas de bon possible, l'app garde la facture", async () => {
    proOrder({ link: JSON.stringify({ uuid: RECEIVER.companyUuid, kind: "person", number: null }) });
    expect(await ask()).toMatchObject({ kind: "refuse", message: expect.stringContaining("L’app fera elle-même la facture") });
    expect(deps.linkedReceiver).not.toHaveBeenCalled();
    expect(deps.claimSale).not.toHaveBeenCalled();
  });

  it("commande avec un rabais : pas de bon, l'app garde la facture", async () => {
    const subtotal = { shopMoney: { amount: "1.00", currencyCode: "CHF" } };
    proOrder({ order: { ...COMMANDE_SHOPIFY, discountCodes: ["CARTE2"], currentSubtotalPriceSet: subtotal } });
    const outcome = await ask();
    expect(outcome).toMatchObject({ kind: "refuse" });
    expect(deps.claimSale).not.toHaveBeenCalled();
  });

  it("déjà facturée par l'app : pas de bon à côté", async () => {
    deps.findInvoiceByOrder.mockResolvedValue({ id: "f1" });
    expect(await ask()).toMatchObject({ kind: "refuse", message: expect.stringContaining("déjà faite") });
    expect(deps.createDeliveryNote).not.toHaveBeenCalled();
  });

  it("refus net d'AbaNinja : la ligne est refusée sans garder la fiche du client", async () => {
    deps.createDeliveryNote.mockResolvedValue(failure(new AbaNinjaError("donnees_refusees", { status: 422 })));
    expect(await ask()).toMatchObject({ kind: "refuse" });
    expect(deps.markNote).toHaveBeenCalledWith(ORDER, { state: "refuse", errorCode: "donnees_refusees" });
    expect(deps.deleteCompany).not.toHaveBeenCalled();
  });

  it("réponse incertaine : à vérifier, et jamais le conseil d'effacer les essais", async () => {
    deps.createDeliveryNote.mockResolvedValue(success({ kind: "incertain" }));
    const outcome = await ask();
    expect(outcome).toMatchObject({ kind: "incertain" });
    expect(JSON.stringify(outcome)).not.toContain("Effacer les factures d’essai");
  });

  it("nouvel essai après un refus : ne supprime JAMAIS la fiche du vrai client, même notée sur la ligne", async () => {
    deps.findSale.mockResolvedValue(success({ ...REAL, noteState: "refuse", ...RECEIVER }));
    expect(await ask()).toMatchObject({ kind: "cree" });
    expect(deps.deleteCompany).not.toHaveBeenCalled();
    expect(deps.createAddress).not.toHaveBeenCalled();
  });
});

describe("commande d'un pro annulée", () => {
  const orderRead = (cancelledAt: string | null) => {
    const purchasingEntity = { __typename: "PurchasingCompany", company: { abaninja: { value: LINK } } };
    return success({ order: COMMANDE_SHOPIFY, contact: { ...contact([], ["pro"]), purchasingEntity, cancelledAt } });
  };

  it("avant son bon : rien n'est créé", async () => {
    deps.fetchOrderForInvoice.mockResolvedValue(orderRead("2026-11-19T11:00:00Z"));
    expect(await ask()).toMatchObject({ kind: "refuse", message: expect.stringContaining("annulée") });
    expect(deps.claimSale).not.toHaveBeenCalled();
  });

  it("pendant la création du bon : le bon est annulé dans la foulée", async () => {
    deps.fetchOrderForInvoice.mockResolvedValueOnce(orderRead(null)).mockResolvedValue(orderRead("2026-11-19T11:05:31Z"));
    deps.cancelSaleNote.mockResolvedValue({ kind: "fait" });
    expect(await ask()).toMatchObject({ kind: "refuse" });
    expect(deps.cancelSaleNote).toHaveBeenCalledWith(SHOP, ORDER);
  });
});

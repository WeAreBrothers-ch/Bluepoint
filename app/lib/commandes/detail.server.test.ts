import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { frenchTypography } from "../abaninja/trial-typography";
import { SALE } from "../abaninja/vente-conversion.test-support";
import { orderNode } from "../agenda/fixtures";
import { success } from "../core/result";
import type { OrderDetailNode } from "./detail";

/** La fiche commande branche bien « déjà facturée ou livrée » sur le bon de livraison : pas de bouton alors. */

const deps = vi.hoisted(() => ({
  runAdminGraphql: vi.fn(),
  findInvoiceByOrder: vi.fn(),
  findSale: vi.fn(),
}));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../shopify/graphql.server", () => ({ runAdminGraphql: deps.runAdminGraphql }));
vi.mock("../agenda/payment-terms.server", () => ({ loadPaymentTerms: vi.fn(async () => new Map()) }));
vi.mock("../factures/repository.server", () => ({ findInvoiceByOrder: deps.findInvoiceByOrder, listInvoices: vi.fn(async () => []) }));
vi.mock("../factures/shortcuts.server", () => ({ channelsByCustomer: vi.fn(() => new Map()), invoiceShortcuts: vi.fn(() => null) }));
vi.mock("../reglages/settings.server", () => ({ loadCompleteSettings: vi.fn(async () => null) }));
vi.mock("../abaninja/vente-repository.server", () => ({ DIRECT_INVOICE_NOTE_STATE: "sans_bon", findSale: deps.findSale }));
vi.mock("../shopify/access.server", () => ({ grantedScopes: vi.fn(async () => null) }));
vi.mock("../commande/reads.server", () => ({ loadCatalog: vi.fn(async () => success({ products: [], truncated: false })) }));
vi.mock("./change.server", () => ({ ORDER_EDIT_SCOPE: "write_order_edits" }));

const { loadOrderPage } = await import("./detail.server");

const ADMIN = {} as AdminApiContext;
const SHOP = "test.myshopify.com";
const NOW = new Date("2026-11-19T11:05:30Z");
const TOO_LATE = { text: frenchTypography("Facture faite avant les bons de livraison : pas de bon pour cette commande."), tone: "info", button: null };
const DELIVERED = { status: "SUCCESS", displayStatus: "FULFILLED", createdAt: "2026-11-18T09:00:00Z" };

function testOrder(overrides: Partial<OrderDetailNode> = {}): OrderDetailNode {
  return {
    ...orderNode({ displayFinancialStatus: "PENDING" }),
    tags: ["fictif"],
    createdAt: "2026-11-19T09:30:00Z",
    email: "luca.fictif@example.com",
    currentTotalDiscountsSet: null,
    currentShippingPriceSet: null,
    currentTotalTaxSet: null,
    discountApplications: { nodes: [] },
    detailLines: { nodes: [] },
    ...overrides,
  };
}

async function saleNoteOf(order: OrderDetailNode) {
  deps.runAdminGraphql.mockResolvedValue(success({ order }));
  return (await loadOrderPage(ADMIN, SHOP, "1042", NOW)).saleNote;
}

beforeEach(() => {
  vi.clearAllMocks();
  deps.findInvoiceByOrder.mockResolvedValue(null);
  deps.findSale.mockResolvedValue(success(null));
});

describe("fiche commande : le bouton du bon de livraison", () => {
  it("commande d'essai ni facturée ni livrée : le bouton est proposé", async () => {
    expect(await saleNoteOf(testOrder())).toMatchObject({ button: { intent: "bon-creer" } });
  });

  it("copie de facture déjà dans l'app : pas de bouton, et la raison", async () => {
    deps.findInvoiceByOrder.mockResolvedValue({ id: "copie-1", shop: SHOP, orderId: "gid://shopify/Order/1042", number: "R02291" });
    expect(await saleNoteOf(testOrder())).toEqual(TOO_LATE);
  });

  it("commande déjà livrée : pas de bouton, et la raison", async () => {
    expect(await saleNoteOf(testOrder({ fulfillments: [DELIVERED] }))).toEqual(TOO_LATE);
  });
});

describe("fiche commande : la facture payée d'un particulier dans AbaNinja", () => {
  async function pageOf(order: OrderDetailNode) {
    deps.runAdminGraphql.mockResolvedValue(success({ order }));
    return loadOrderPage(ADMIN, SHOP, "1039", NOW);
  }

  const paidPrivate = (): OrderDetailNode => testOrder({ ...orderNode({ displayFinancialStatus: "PAID" }), tags: [] });

  it("commande payée d'un particulier, pas encore facturée dans AbaNinja : le bouton", async () => {
    const page = await pageOf(paidPrivate());
    expect(page.privateInvoice).toMatchObject({ canAct: true });
    expect(page.saleNote).toBeNull();
  });

  it("pas pour une commande d'essai, d'un pro ou pas encore payée", async () => {
    expect((await pageOf(testOrder({ displayFinancialStatus: "PAID" }))).privateInvoice).toBeNull();
    const pro = paidPrivate();
    expect((await pageOf({ ...pro, customer: pro.customer === null ? null : { ...pro.customer, tags: ["pro"] } })).privateInvoice).toBeNull();
    expect((await pageOf({ ...paidPrivate(), displayFinancialStatus: "PENDING" })).privateInvoice).toBeNull();
  });

  it("facture faite : son état, et aucun bandeau de bon de livraison", async () => {
    deps.findSale.mockResolvedValue(success({ ...SALE, isTest: false, noteState: "sans_bon", invoiceState: "creee", invoiceNumber: "R02300", paymentState: "inscrit" }));
    const page = await pageOf(paidPrivate());
    expect(page.privateInvoice).toMatchObject({ tone: "success", canAct: false });
    expect(page.saleNote).toBeNull();
  });
});

describe("fiche commande d'un pro annulée", () => {
  async function problemOf(row: unknown) {
    deps.findSale.mockResolvedValue(success(row));
    deps.runAdminGraphql.mockResolvedValue(success({ order: testOrder({ tags: [], cancelledAt: "2026-11-19T10:00:00Z" }) }));
    return (await loadOrderPage(ADMIN, SHOP, "1042", NOW)).problem;
  }

  it("rappelle la facture ou le bon resté dans AbaNinja", async () => {
    expect(await problemOf({ ...SALE, isTest: false, invoiceState: "creee", invoiceNumber: "R02300" })).toContain("R02300");
    expect(await problemOf({ ...SALE, isTest: false, reference: "BP-CMD-1042" })).toContain("BP-CMD-1042");
  });

  it("bon annulé, refusé ou commande sans pièce : rien de plus", async () => {
    for (const row of [null, { ...SALE, isTest: false, noteState: "annule" }, { ...SALE, isTest: false, noteState: "refuse" }]) {
      expect(await problemOf(row)).toBe("Cette commande a été annulée : rien à livrer.");
    }
  });
});

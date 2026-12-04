import { validateInvoiceInput } from "@bluepoint/facture-qr";
import { describe, expect, it } from "vitest";
import { FACTURE_EXEMPLE } from "../../../packages/facture-qr/src/fixtures/facture";
import { privateInvoiceBody, privateInvoiceSkip, privatePayment, privateReference, type PrivateOrderFacts } from "./prive-plan";

const INPUT = validateInvoiceInput(FACTURE_EXEMPLE);
const PRIVATE: PrivateOrderFacts = { orderTags: [], customerTags: [], purchasingEntityType: "Customer", financialStatus: "PAID" };

describe("quelles commandes ont leur facture payée dans AbaNinja", () => {
  it("la commande payée d'un particulier en a une", () => {
    expect(privateInvoiceSkip(PRIVATE)).toBeNull();
  });

  it("pas une commande d'essai, même quand seul le client est étiqueté « fictif »", () => {
    expect(privateInvoiceSkip({ ...PRIVATE, customerTags: ["fictif"] })).toContain("essai");
    expect(privateInvoiceSkip({ ...PRIVATE, orderTags: ["fictif"] })).toContain("essai");
  });

  it("pas un professionnel (étiquette « pro » ou acheteur d'entreprise)", () => {
    expect(privateInvoiceSkip({ ...PRIVATE, customerTags: ["pro"] })).toContain("professionnel");
    expect(privateInvoiceSkip({ ...PRIVATE, purchasingEntityType: "PurchasingCompany" })).toContain("professionnel");
  });

  it("pas avant d'être entièrement payée, ni après un remboursement", () => {
    for (const status of ["PENDING", "PARTIALLY_PAID", "AUTHORIZED", "PARTIALLY_REFUNDED", "REFUNDED", null]) {
      expect(privateInvoiceSkip({ ...PRIVATE, financialStatus: status })).toContain("payée");
    }
  });
});

describe("la facture et son paiement", () => {
  it("référence tirée du numéro de commande", () => {
    expect(privateReference("#1039")).toBe("BP-CMD-1039");
  });

  it("datée et échue le jour du paiement, au nom de l'acheteur, aux mêmes lignes et au même total", () => {
    const body = privateInvoiceBody(INPUT, { reference: "BP-CMD-1039", orderName: "#1039", paidOn: "2026-12-01" });
    expect(body.ok).toBe(true);
    if (!body.ok) return;
    expect(body.value).toMatchObject({
      reference: "BP-CMD-1039",
      invoiceDate: "2026-12-01",
      dueDate: "2026-12-01",
      pricesIncludeVat: true,
      currencyCode: "CHF",
      terms: "Payée le 01.12.2026.",
    });
    expect(body.value.title).toContain("#1039");
    expect(body.value.title?.length).toBeLessThanOrEqual(75);
    expect(body.value.publicNotes).toBe("Commande #1039 de Claire Monnier (Restaurant Le Pressoir), payée le 01.12.2026.");
    const total = body.value.positions.reduce((sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity, 0);
    expect(total).toBe(INPUT.totalCents);
  });

  it("refuse une commande que les lignes AbaNinja ne savent pas encore porter (rabais)", () => {
    const discounted = { ...INPUT, discounts: [{ label: "Rabais", amountCents: 1000 }] };
    const body = privateInvoiceBody(discounted, { reference: "BP-CMD-1039", orderName: "#1039", paidOn: "2026-12-01" });
    expect(body).toMatchObject({ ok: false, error: { message: expect.stringContaining("rabais") } });
  });

  it("paiement du montant entier, le jour et par le moyen notés par Shopify", () => {
    expect(privatePayment(INPUT, "#1039", { paidOn: "2026-12-01", gateway: "shopify_payments" })).toEqual({
      amountChf: 1551,
      paymentDate: "2026-12-01",
      paymentType: "DEBIT_CREDIT_CARD",
      info: "Commande #1039 payée sur Shopify (shopify_payments).",
    });
    expect(privatePayment(INPUT, "#1039", { paidOn: "2026-12-01", gateway: "TWINT" }).paymentType).toBe("TWINT");
    expect(privatePayment(INPUT, "#1039", { paidOn: "2026-12-01", gateway: "manual" }).paymentType).toBe("CASH");
  });
});

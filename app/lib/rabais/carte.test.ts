import { describe, expect, it } from "vitest";
import { paidWithoutCard, usedCardDiscount, type PaymentSource } from "./carte";

function payment(overrides: Partial<PaymentSource> = {}): PaymentSource {
  return { kind: "SALE", status: "SUCCESS", gateway: "shopify_payments", paymentDetails: { __typename: "CardPaymentDetails" }, ...overrides };
}

describe("rabais « paiement par carte »", () => {
  it("reconnaît le code, quelle que soit la casse", () => {
    expect(usedCardDiscount([" carte2 "])).toBe(true);
    expect(usedCardDiscount(["AUTRE"])).toBe(false);
  });

  it("payée par TWINT, PayPal ou à la main : rabais pas dû", () => {
    expect(paidWithoutCard([payment({ paymentDetails: { __typename: "LocalPaymentMethodsPaymentDetails" } })])).toBe(true);
    expect(paidWithoutCard([payment({ gateway: "paypal", paymentDetails: { __typename: "PaypalWalletPaymentDetails" } })])).toBe(true);
    expect(paidWithoutCard([payment({ gateway: "manual", paymentDetails: null })])).toBe(true);
  });

  it("payée par carte, dans le doute ou pas encore payée : rien à signaler ici", () => {
    expect(paidWithoutCard([payment()])).toBe(false);
    expect(paidWithoutCard([payment({ paymentDetails: null })])).toBe(false);
    expect(paidWithoutCard([payment({ status: "FAILURE", gateway: "manual", paymentDetails: null })])).toBe(false);
    expect(paidWithoutCard([])).toBe(false);
  });
});

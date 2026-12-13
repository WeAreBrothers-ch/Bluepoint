import { describe, expect, it } from "vitest";
import type { IsoDate } from "../metafields/definitions";
import { amountLeft, paidMeansOf, proPaymentMeans } from "./pro-paiement-regles";

function paid(gateway: string, tags: readonly string[] = []) {
  return { tags, transactions: [{ kind: "SALE", status: "SUCCESS", processedAt: "2026-12-11T09:00:00Z", gateway }] };
}

describe("comment un pro a payé", () => {
  it("carte, TWINT et PayPal : d'après Shopify", () => {
    expect(proPaymentMeans(paid("shopify_payments"))).toEqual({ kind: "a_inscrire", type: "DEBIT_CREDIT_CARD" });
    expect(proPaymentMeans(paid("Datatrans TWINT"))).toEqual({ kind: "a_inscrire", type: "TWINT" });
    expect(proPaymentMeans(paid("paypal"))).toEqual({ kind: "a_inscrire", type: "PAYPAL" });
  });

  it("noté à la main : d'après l'étiquette de « Le client a payé »", () => {
    expect(proPaymentMeans(paid("manual", ["paiement-virement"]))).toEqual({ kind: "virement" });
    expect(proPaymentMeans(paid("manual", ["paiement-twint"]))).toEqual({ kind: "a_inscrire", type: "TWINT" });
    expect(proPaymentMeans(paid("manual", ["paiement-cash"]))).toEqual({ kind: "a_inscrire", type: "CASH" });
    expect(proPaymentMeans(paid("Cash on Delivery (COD)"))).toEqual({ kind: "a_inscrire", type: "CASH" });
  });

  it("noté à la main sans moyen, ou avec deux : jamais « espèces » par défaut", () => {
    expect(proPaymentMeans(paid("manual"))).toEqual({ kind: "inconnu" });
    expect(proPaymentMeans({ tags: [], transactions: [] })).toEqual({ kind: "inconnu" });
    expect(proPaymentMeans(paid("manual", ["paiement-virement", "paiement-cash"]))).toEqual({ kind: "inconnu" });
  });

  it("commande pas encore payée : rien à inscrire", () => {
    const today = "2026-12-12" as IsoDate;
    expect(paidMeansOf({ ...paid("manual"), displayFinancialStatus: "PENDING" }, today)).toBeNull();
    expect(paidMeansOf({ ...paid("manual"), displayFinancialStatus: "PAID" }, today)).toEqual({ kind: "inconnu" });
  });
});

describe("montant à inscrire", () => {
  it("tout le total, ou seulement le reste après un acompte", () => {
    expect(amountLeft({ state: "envoyee", openAmount: 1551 }, 1551)).toBe(1551);
    expect(amountLeft({ state: "envoyee", openAmount: null }, 1551)).toBe(1551);
    expect(amountLeft({ state: "partiellement_payee", openAmount: 551 }, 1551)).toBe(551);
    expect(amountLeft({ state: "en_retard", openAmount: 551 }, 1551)).toBe(551);
  });

  it("payée en partie sans montant restant lisible : on ne devine pas", () => {
    expect(amountLeft({ state: "partiellement_payee", openAmount: null }, 1551)).toBeNull();
  });
});

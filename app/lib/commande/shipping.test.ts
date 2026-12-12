import { describe, expect, it } from "vitest";
import { expectedShippingCents, shippingLineFor } from "./shipping";

describe("frais de livraison par téléphone", () => {
  it("camion et Poste : 20 CHF ; retrait : aucune ligne", () => {
    expect(shippingLineFor("livraison")).toEqual({ title: "Livraison BluePoint", priceWithCurrency: { amount: "20.00", currencyCode: "CHF" } });
    expect(shippingLineFor("poste")).toEqual({ title: "Envoi par la Poste", priceWithCurrency: { amount: "20.00", currencyCode: "CHF" } });
    expect(shippingLineFor("retrait")).toBeNull();
  });

  it("offerts dès 24 bouteilles, et rien tant qu'aucun vin n'est choisi", () => {
    expect(expectedShippingCents("poste", 18)).toBe(2000);
    expect(expectedShippingCents("livraison", 24)).toBe(0);
    expect(expectedShippingCents("retrait", 6)).toBe(0);
    expect(expectedShippingCents("livraison", 0)).toBe(0);
  });
});

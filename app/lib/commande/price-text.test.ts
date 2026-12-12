import { describe, expect, it } from "vitest";
import { NBSP } from "../format/typography";
import { winePriceText } from "./price-text";

/** formatChf met une espace insécable après « CHF ». */
const chf = (amount: string) => `CHF\u00A0${amount}`;

const barolo = { priceCents: 4200, proPriceCents: 3650 };
const sansPrixPro = { priceCents: 4200, proPriceCents: null };

describe("prix d'un vin dans « Prendre une commande »", () => {
  it("montre seulement le prix du client choisi, à la bouteille et au carton de 6", () => {
    expect(winePriceText(barolo, "pro")).toBe(`${chf("36.50")} la bouteille · ${chf("219.00")} le carton (prix${NBSP}pro)`);
    expect(winePriceText(barolo, "particulier")).toBe(`${chf("42.00")} la bouteille · ${chf("252.00")} le carton`);
  });

  it("montre les deux prix tant qu'aucun client n'est choisi", () => {
    expect(winePriceText(barolo, null)).toBe(`Bouteille\u202F: ${chf("36.50")} pro, ${chf("42.00")} particulier`);
  });

  it("sans prix pro, le pro paie le prix particulier et la liste le dit", () => {
    expect(winePriceText(sansPrixPro, "pro")).toBe(`${chf("42.00")} la bouteille · ${chf("252.00")} le carton (pas de prix${NBSP}pro)`);
    expect(winePriceText(sansPrixPro, null)).toBe(`Bouteille\u202F: pas de prix pro, ${chf("42.00")} particulier`);
  });
});

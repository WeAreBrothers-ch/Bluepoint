import { describe, expect, it } from "vitest";
import { priceLine, pricePairProblem, suggestedPublicCents } from "./pro";

/** formatChf met une espace insécable après « CHF ». */
const chf = (amount: string) => `CHF\u00A0${amount}`;

describe("prix pro et prix particulier", () => {
  it("propose un prix particulier à +15 % du prix pro, au centime", () => {
    expect(suggestedPublicCents(4500)).toBe(5175);
    expect(suggestedPublicCents(1800)).toBe(2070);
    expect(suggestedPublicCents(3652)).toBe(4200);
  });

  it("affiche les deux prix", () => {
    expect(priceLine(4200, 3652)).toBe(`Prix pro ${chf("36.52")} · particuliers ${chf("42.00")}`);
  });

  it("dit ce que paient les pros quand le vin n'a pas de prix pro", () => {
    expect(priceLine(4200, null)).toBe(`Particuliers ${chf("42.00")} · pas de prix pro : les pros paient ce prix`);
  });

  it("refuse un prix pro plus cher que le prix particulier, accepte deux prix égaux", () => {
    expect(pricePairProblem(4500, 4200)).toBe("Le prix pro est plus cher que le prix particulier. Vérifiez les deux prix.");
    expect(pricePairProblem(4200, 4200)).toBeNull();
    expect(pricePairProblem(3652, 4200)).toBeNull();
  });
});

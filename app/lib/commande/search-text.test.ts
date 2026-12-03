import { describe, expect, it } from "vitest";
import { allowedTypos, foldText, nearPrefix, phoneDigitForms, typedPhoneDigits, typoDistance } from "./search-text";

describe("foldText", () => {
  it("retire majuscules, accents, apostrophes et ponctuation", () => {
    expect(foldText("L'Épis Taff' Bistrot Sàrl")).toBe("l epis taff bistrot sarl");
    expect(foldText("Fondation Mïeutique, G.Mastropaolo")).toBe("fondation mieutique g mastropaolo");
    expect(foldText("Petit Bœuf & Cie")).toBe("petit boeuf et cie");
  });
});

describe("typoDistance", () => {
  it("compte les lettres en trop, en moins, remplacées ou inversées", () => {
    expect(typoDistance("gamba", "gamba", 2)).toBe(0);
    expect(typoDistance("gambaa", "gamba", 2)).toBe(1);
    expect(typoDistance("stefane", "stephane", 2)).toBe(2);
    expect(typoDistance("mnonier", "monnier", 2)).toBe(1);
  });

  it("s'arrête au-delà du maximum", () => {
    expect(typoDistance("lordane", "vintage", 1)).toBe(2);
    expect(typoDistance("ab", "abcdef", 1)).toBe(2);
  });
});

describe("nearPrefix", () => {
  it("reconnaît le début d'un mot mal tapé", () => {
    expect(nearPrefix("restaurnt", "restaurant")).toBe(true);
    expect(nearPrefix("vintaje", "vintagewinebar")).toBe(true);
    expect(nearPrefix("gambaa", "gamba")).toBe(true);
  });

  it("ne tolère aucune faute sous 4 lettres, et pas un autre mot", () => {
    expect(allowedTypos("bar")).toBe(0);
    expect(nearPrefix("bat", "bar")).toBe(false);
    expect(nearPrefix("lordane", "vintage")).toBe(false);
  });
});

describe("numéros", () => {
  it("écrit un numéro suisse avec et sans indicatif", () => {
    expect(phoneDigitForms("+41213122092")).toEqual(["41213122092", "0213122092"]);
    expect(phoneDigitForms("+33612345678")).toEqual(["33612345678"]);
  });

  it("ramène « 0041 » à « 41 »", () => {
    expect(typedPhoneDigits("0041 21 312")).toBe("4121312");
    expect(typedPhoneDigits("021 312 20 92")).toBe("0213122092");
  });
});

import { describe, expect, it } from "vitest";
import { currentMenuHref, MENU } from "./menu";

describe("menu", () => {
  it("allume la page ouverte", () => {
    for (const { href } of MENU) expect(currentMenuHref(href)).toBe(href);
  });

  it("ne confond pas « Prendre une commande » et la liste des commandes", () => {
    expect(currentMenuHref("/app/commande")).toBe("/app/commande");
    expect(currentMenuHref("/app/commandes")).toBe("/app");
    expect(currentMenuHref("/app/commandes/1042")).toBe("/app");
  });

  it("garde la case allumée sur les pages rangées dessous", () => {
    expect(currentMenuHref("/app/clients/12")).toBe("/app/clients");
    expect(currentMenuHref("/app/clients/pros")).toBe("/app/clients");
    expect(currentMenuHref("/app/litres")).toBe("/app/stock");
    expect(currentMenuHref("/app/litres/feuille")).toBe("/app/stock");
    expect(currentMenuHref("/app/reglages")).toBe("/app/factures");
    expect(currentMenuHref("/app/stock/")).toBe("/app/stock");
  });

  it("n'allume rien ailleurs", () => {
    expect(currentMenuHref("/app/aide")).toBeNull();
    expect(currentMenuHref("/")).toBeNull();
  });

  it("garde des mots assez courts pour un petit téléphone", () => {
    for (const { shortLabel } of MENU) expect(shortLabel.length).toBeLessThanOrEqual(10);
  });
});

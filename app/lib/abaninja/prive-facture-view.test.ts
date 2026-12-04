import { describe, expect, it } from "vitest";
import { privateInvoiceView } from "./prive-facture-view";
import { frenchTypography } from "./trial-typography";
import { SALE } from "./vente-conversion.test-support";
import type { AbaNinjaSale } from "./vente-repository.server";

const NOW = new Date("2026-12-04T10:00:00Z");
const RECENT = new Date("2026-12-04T09:59:30Z");
const OLD = new Date("2026-12-04T09:00:00Z");
const DIRECT: AbaNinjaSale = { ...SALE, isTest: false, reference: "BP-CMD-1039", noteState: "sans_bon", noteUuid: null, noteNumber: null, invoiceState: "en_cours", updatedAt: RECENT };
const MADE: AbaNinjaSale = { ...DIRECT, invoiceState: "creee", invoiceUuid: "77777777-7777-4777-8777-777777777777", invoiceNumber: "R02300" };

describe("la facture AbaNinja d'un particulier, vue de la fiche commande", () => {
  it("rien à montrer pour une commande qui n'en a pas besoin", () => {
    expect(privateInvoiceView(null, false, NOW)).toBeNull();
  });

  it("pas encore faite : le bouton, avec un rappel pour ne pas la faire deux fois", () => {
    const view = privateInvoiceView(null, true, NOW);
    expect(view).toMatchObject({ tone: "info", canAct: true });
    expect(view?.text).toContain(frenchTypography("faite à la main"));
  });

  it("faite et payée : le numéro AbaNinja, sans bouton", () => {
    expect(privateInvoiceView({ ...MADE, paymentState: "inscrit" }, true, NOW)).toEqual({
      text: frenchTypography("La facture R02300 est faite et payée dans AbaNinja."),
      tone: "success",
      canAct: false,
    });
  });

  it("faite sans paiement : le bouton reprend le paiement", () => {
    expect(privateInvoiceView(MADE, true, NOW)).toMatchObject({ tone: "warning", canAct: true });
  });

  it("en cours, puis à vérifier si elle s'est arrêtée en route (jamais de bouton : elle existe peut-être)", () => {
    expect(privateInvoiceView(DIRECT, true, NOW)).toMatchObject({ tone: "info", canAct: false });
    const stuck = privateInvoiceView({ ...DIRECT, updatedAt: OLD }, true, NOW);
    expect(stuck).toMatchObject({ tone: "warning", canAct: false });
    expect(stuck?.text).toContain("BP-CMD-1039");
    expect(privateInvoiceView({ ...DIRECT, invoiceState: "incertaine" }, true, NOW)).toMatchObject({ tone: "warning", canAct: false });
  });

  it("paiement en cours d'inscription, puis à vérifier", () => {
    expect(privateInvoiceView({ ...MADE, paymentState: "incertain" }, true, NOW)).toMatchObject({ tone: "info", canAct: false });
    expect(privateInvoiceView({ ...MADE, paymentState: "incertain", updatedAt: OLD }, true, NOW)).toMatchObject({ tone: "warning", canAct: false });
  });

  it("refusée par AbaNinja : le bouton pour réessayer", () => {
    expect(privateInvoiceView({ ...DIRECT, invoiceState: null }, true, NOW)).toMatchObject({ tone: "critical", canAct: true });
  });

  it("une facture faite reste affichée même si la commande a été remboursée depuis", () => {
    expect(privateInvoiceView({ ...MADE, paymentState: "inscrit" }, false, NOW)).toMatchObject({ tone: "success" });
  });
});

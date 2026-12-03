import { describe, expect, it } from "vitest";
import { toDirectoryEntry } from "./customer-directory";
import { customerTitle, hitFromEntry, hitFromOption, mergeHits } from "./customer-hits";
import { toCustomerOption } from "./customers";
import { customerNode, directoryNode } from "./fixtures";

const ENTRY = toDirectoryEntry(directoryNode());

describe("hitFromEntry", () => {
  it("donne l'entreprise en titre, puis le téléphone, l'e-mail et la localité", () => {
    expect(ENTRY === null ? null : hitFromEntry(ENTRY)).toMatchObject({
      title: "Vintage Wine Bar Sàrl",
      details: "021 312 20 92 · info@vintagewinebar.ch · 1003 Lausanne",
      isPro: true,
      customer: null,
    });
  });
});

describe("hitFromOption", () => {
  it("garde la fiche complète trouvée par Shopify", () => {
    const option = toCustomerOption(customerNode());
    expect(option === null ? null : hitFromOption(option).customer).toBe(option);
  });
});

describe("customerTitle", () => {
  it("nomme un pro par son entreprise et un particulier par son nom", () => {
    const pro = toCustomerOption(customerNode({ displayName: "info@lapoesia.ch", tags: ["pro"] }));
    const prive = toCustomerOption(customerNode({ displayName: "Anne Dupont", tags: [] }));
    expect(pro === null ? null : customerTitle(pro)).toBe("La Poésia");
    expect(prive === null ? null : customerTitle(prive)).toBe("Anne Dupont");
  });
});

describe("mergeHits", () => {
  it("ne montre pas deux fois un client trouvé des deux côtés", () => {
    const option = toCustomerOption(customerNode({ id: "gid://shopify/Customer/1" }));
    const other = toCustomerOption(customerNode({ id: "gid://shopify/Customer/99" }));
    if (ENTRY === null || option === null || other === null) throw new Error("données de test illisibles");
    expect(mergeHits([ENTRY], [option, other]).map((hit) => hit.id)).toEqual(["gid://shopify/Customer/1", "gid://shopify/Customer/99"]);
  });
});

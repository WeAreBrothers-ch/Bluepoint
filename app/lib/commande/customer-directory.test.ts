import { describe, expect, it } from "vitest";
import { toDirectoryEntry } from "./customer-directory";
import { directoryNode } from "./fixtures";

describe("toDirectoryEntry", () => {
  it("met l'entreprise d'un pro en titre, pas son e-mail", () => {
    const entry = toDirectoryEntry(directoryNode());
    expect(entry?.title).toBe("Vintage Wine Bar Sàrl");
    expect(entry?.email).toBe("info@vintagewinebar.ch");
    expect(entry?.isPro).toBe(true);
    expect(entry?.orders).toBe(3);
  });

  it("garde un seul numéro quand la fiche et l'adresse portent le même", () => {
    expect(toDirectoryEntry(directoryNode())?.phones).toEqual(["+41213122092"]);
  });

  it("met le nom de la personne en titre pour un particulier, même avec une société sur l'adresse", () => {
    const entry = toDirectoryEntry(
      directoryNode({
        displayName: "Stéphane Gamba",
        firstName: "Stéphane",
        lastName: "Gamba",
        tags: [],
        companyContactProfiles: [],
        defaultAddress: { company: "Caianisa", zip: "1041", city: "Poliez-Pittet", phone: "0788797411" },
      }),
    );
    expect(entry?.title).toBe("Stéphane Gamba");
    expect(entry?.companies).toEqual(["Caianisa"]);
    expect(entry?.isPro).toBe(false);
    expect(entry?.phones).toEqual(["+41213122092", "+41788797411"]);
  });

  it("reconnaît un pro sans entreprise (étiquette « pro ») et lit une boutique sans B2B", () => {
    const entry = toDirectoryEntry(
      directoryNode({ companyContactProfiles: undefined, displayName: "Garage Dind", lastName: "Garage Dind", defaultAddress: null }),
    );
    expect(entry?.title).toBe("Garage Dind");
    expect(entry?.isPro).toBe(true);
    expect(entry?.zip).toBeNull();
  });

  it("écarte un identifiant illisible et un nombre de commandes illisible", () => {
    expect(toDirectoryEntry(directoryNode({ id: "Customer/1" }))).toBeNull();
    expect(toDirectoryEntry(directoryNode({ numberOfOrders: "?" }))?.orders).toBe(0);
  });
});

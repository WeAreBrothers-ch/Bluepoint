import { describe, expect, it } from "vitest";
import { toDirectoryEntries } from "./customer-directory";
import { indexDirectory, searchDirectory } from "./customer-directory-search";
import { directoryNode } from "./fixtures";

/** Les cas que la recherche de Shopify ratait le 03.12.2026, sur des clients comme ceux de la boutique. */

const INDEX = indexDirectory(
  toDirectoryEntries([
    directoryNode(),
    directoryNode({
      id: "gid://shopify/Customer/2",
      displayName: "info@resto-tennisdevidy.ch",
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "info@resto-tennisdevidy.ch" },
      defaultPhoneNumber: null,
      defaultAddress: null,
      companyContactProfiles: [{ company: { name: "Restaurant du Tennis de Vidy" } }],
    }),
    directoryNode({
      id: "gid://shopify/Customer/3",
      displayName: "arnaud.dind@garagedind.ch",
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "arnaud.dind@garagedind.ch" },
      defaultPhoneNumber: null,
      defaultAddress: { company: null, zip: "1095", city: "Lutry", phone: null },
      companyContactProfiles: [{ company: { name: "Garage Dind" } }],
    }),
    directoryNode({
      id: "gid://shopify/Customer/4",
      displayName: "Stéphane Gamba",
      firstName: "Stéphane",
      lastName: "Gamba",
      tags: [],
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "s.gamba@caianisa.ch" },
      defaultPhoneNumber: null,
      defaultAddress: { company: null, zip: "1041", city: "Poliez-Pittet", phone: "0788797411" },
      companyContactProfiles: [],
    }),
    directoryNode({
      id: "gid://shopify/Customer/5",
      displayName: "sebastien@loiseaumoqueur.ch",
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "sebastien@loiseaumoqueur.ch" },
      defaultPhoneNumber: null,
      defaultAddress: null,
      companyContactProfiles: [{ company: { name: "L'Oiseau moqueur Sàrl" } }],
    }),
    directoryNode({
      id: "gid://shopify/Customer/6",
      displayName: "Roland",
      firstName: null,
      lastName: "Roland",
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "info@lebardutennis.ch" },
      defaultPhoneNumber: null,
      defaultAddress: null,
      companyContactProfiles: [{ company: { name: "Roland Bar du Tennis de Montchoisi" } }],
    }),
  ]),
);

function titles(raw: string): string[] {
  return searchDirectory(INDEX, raw, 10)?.hits.map((hit) => hit.title) ?? [];
}

describe("searchDirectory : noms et entreprises", () => {
  it("trouve un pro par le nom de son entreprise, même quand Shopify ne connaît que son e-mail", () => {
    expect(titles("Vintage Wine Bar")).toEqual(["Vintage Wine Bar Sàrl"]);
    expect(titles("Garage Dind")).toEqual(["Garage Dind"]);
  });

  it("accepte les mots dans n'importe quel ordre, tapés à moitié, sans accents ni petits mots", () => {
    expect(titles("vidy tennis")).toEqual(["Restaurant du Tennis de Vidy"]);
    expect(titles("rest tenn")).toEqual(["Restaurant du Tennis de Vidy"]);
    expect(titles("restaurant le tennis vidy")).toEqual(["Restaurant du Tennis de Vidy"]);
    expect(titles("stephane")).toEqual(["Stéphane Gamba"]);
    expect(titles("loiseau")).toEqual(["L'Oiseau moqueur Sàrl"]);
  });

  it("met d'abord le client dont le nom commence par le texte tapé", () => {
    expect(titles("tennis")).toEqual(["Restaurant du Tennis de Vidy", "Roland Bar du Tennis de Montchoisi"]);
    expect(titles("roland")[0]).toBe("Roland Bar du Tennis de Montchoisi");
  });

  it("cherche aussi dans l'e-mail et la localité", () => {
    expect(titles("caianisa")).toEqual(["Stéphane Gamba"]);
    expect(titles("lutry")).toEqual(["Garage Dind"]);
  });
});

describe("searchDirectory : numéros", () => {
  it("trouve un numéro écrit à la suisse, avec indicatif, ou seulement sa fin", () => {
    expect(titles("021 312 20 92")).toEqual(["Vintage Wine Bar Sàrl"]);
    expect(titles("+41 21 312 20 92")).toEqual(["Vintage Wine Bar Sàrl"]);
    expect(titles("0041213122092")).toEqual(["Vintage Wine Bar Sàrl"]);
    expect(titles("20 92")).toEqual(["Vintage Wine Bar Sàrl"]);
    expect(titles("078 879")).toEqual(["Stéphane Gamba"]);
  });

  it("trouve un NPA", () => {
    expect(titles("1095")).toEqual(["Garage Dind"]);
  });
});

describe("searchDirectory : fautes de frappe", () => {
  it("propose les noms proches quand rien d'exact ne sort", () => {
    const result = searchDirectory(INDEX, "Gambaa", 10);
    expect(result?.approximate).toBe(true);
    expect(result?.hits.map((hit) => hit.title)).toEqual(["Stéphane Gamba"]);
    expect(titles("stefane gamba")).toEqual(["Stéphane Gamba"]);
    expect(titles("vintaje")).toEqual(["Vintage Wine Bar Sàrl"]);
  });

  it("ne propose rien de proche quand un résultat exact existe", () => {
    expect(searchDirectory(INDEX, "garage", 10)?.approximate).toBe(false);
  });

  it("ne trouve rien pour un nom inconnu", () => {
    expect(searchDirectory(INDEX, "Zurbriggen", 10)).toEqual({ hits: [], total: 0, approximate: false });
  });
});

describe("searchDirectory : limites", () => {
  it("attend au moins 2 caractères", () => {
    expect(searchDirectory(INDEX, "g", 10)).toBeNull();
    expect(searchDirectory(INDEX, " - ", 10)).toBeNull();
  });

  it("compte tous les clients trouvés, au-delà de ceux affichés", () => {
    const result = searchDirectory(INDEX, "ch", 2);
    expect(result?.hits).toHaveLength(2);
    expect(result?.total).toBeGreaterThan(2);
  });

  it("à score égal, met d'abord le client qui commande le plus", () => {
    expect(titles("info")[0]).toBe("Vintage Wine Bar Sàrl");
  });
});

import { describe, expect, it } from "vitest";
import { compareCards } from "./match";
import { card, client, side, UUID_FAVRE, UUID_LAC, UUID_PARC } from "./test-builders";
import { toComparisonView } from "./view";

const listing = (cards: ReturnType<typeof card>[]) => ({ cards, skipped: 0, truncated: false });

function view(cards: ReturnType<typeof card>[], shopify: ReturnType<typeof side>) {
  return toComparisonView(compareCards(cards, shopify), shopify, listing(cards));
}

describe("toComparisonView", () => {
  it("compte les fiches de chaque groupe, sociétés et personnes, avec ou sans e-mail", () => {
    const cards = [
      card(),
      card({ uuid: UUID_PARC, name: "Hôtel du Parc", emails: ["parc@hotel.ch"], phone: null }),
      card({ uuid: UUID_FAVRE, kind: "person", name: "Luc Favre", emails: [], phone: null }),
    ];
    const result = view(cards, side([client({ email: "info@lac.ch" })]));
    expect(result.counts).toEqual({ meme_email: 1, a_verifier: 0, absent: 2, relie: 0, ignore: 0 });
  });

  it("explique qu'un e-mail partagé par plusieurs fiches n'est pas repris : la fiche est créée sans", () => {
    const cards = [card(), card({ uuid: UUID_PARC, name: "Hôtel du Parc", emails: ["info@lac.ch"] })];
    const row = view(cards, side([])).groups.absent.find((absentRow) => absentRow.card.uuid === UUID_PARC);
    expect(row?.card.email).toBeNull();
    expect(row?.note).toBe(
      "Son e-mail est aussi sur d’autres fiches d’AbaNinja\u202F: sera créé en client pro, sans e-mail. Il pourra se connecter à la boutique quand son e-mail sera ajouté dans Shopify.",
    );
  });

  it("dit pourquoi une fiche est mise de côté d'office", () => {
    const cards = [
      card({ archived: true }),
      card({ uuid: UUID_PARC, name: "Clients privés", number: "1062" }),
      card({ uuid: UUID_FAVRE, name: "Client pro fictif · essai BluePoint" }),
    ];
    expect(view(cards, side([])).groups.ignore.map((row) => row.autoReason)).toEqual(["archivee", "prives", "essai"]);
  });

  it("écrit les raisons en mots et montre où habite le client", () => {
    const shopify = side([client({ names: ["Restaurant du Lac"], phone: "+41211234567", town: "1095 Lutry" })]);
    const [row] = view([card()], shopify).groups.a_verifier;
    expect(row?.candidates).toEqual([
      { customerId: "gid://shopify/Customer/1", name: "Paul Martin", email: "paul@exemple.ch", place: "1095 Lutry", isPro: false, reasons: ["même nom", "même téléphone"] },
    ]);
  });

  it("décrit la fiche : type, numéro, e-mail, lieu", () => {
    const [row] = view([card({ tags: ["Restaurant"] })], side([])).groups.absent;
    expect(row?.card).toEqual({
      uuid: UUID_LAC,
      name: "Restaurant du Lac Sàrl",
      number: "A0153",
      isCompany: true,
      kindLabel: "Société",
      email: "info@lac.ch",
      place: "1095 Lutry",
      tags: ["Restaurant"],
    });
    expect(row?.note).toBe("Sera créé en client pro. Aucun e-mail ne lui sera envoyé.");
  });

  it("dit ce qu'une personne recevra d'AbaNinja", () => {
    const person = { uuid: UUID_FAVRE, kind: "person" as const, name: "Luc Favre", emails: ["luc@favre.ch"] };
    expect(view([card({ ...person, phone: null })], side([])).groups.absent[0]?.note).toBe(
      "Sera créé avec son adresse d’AbaNinja. Aucun e-mail ne lui sera envoyé.",
    );
    expect(view([card({ ...person, phone: null, address: null })], side([])).groups.absent[0]?.note).toBe(
      "Sera créé dans la boutique. Aucun e-mail ne lui sera envoyé.",
    );
  });

  it("une fiche sans e-mail est créée quand même, et la page dit ce que ça change", () => {
    const [company] = view([card({ emails: [] })], side([])).groups.absent;
    expect(company?.note).toBe(
      "Pas d’e-mail dans AbaNinja\u202F: sera créé en client pro, sans e-mail. Il pourra se connecter à la boutique quand son e-mail sera ajouté dans Shopify.",
    );
    const [person] = view([card({ kind: "person", name: "Luc Favre", emails: [] })], side([])).groups.absent;
    expect(person?.note).toBe(
      "Pas d’e-mail dans AbaNinja\u202F: sera créé sans e-mail. Il pourra se connecter à la boutique quand son e-mail sera ajouté dans Shopify.",
    );
  });

  it("dit quel e-mail servira, et qu'un e-mail déjà pris n'est pas repris", () => {
    const parc = card({ uuid: UUID_PARC, name: "Hôtel du Parc", emails: ["pris@x.ch"], phone: null });
    const holder = client({ email: "pris@x.ch", link: { uuid: UUID_PARC, kind: "company", number: null }, proReady: true });
    const both = view([card({ emails: ["pris@x.ch", "libre@x.ch"] }), parc], side([holder]));
    expect(both.groups.absent[0]?.card.email).toBe("libre@x.ch");
    const blocked = view([card({ emails: ["pris@x.ch"] }), parc], side([holder])).groups.absent[0];
    expect(blocked?.note).toBe(
      "Son e-mail est déjà celui de Paul Martin dans la boutique\u202F: sera créé en client pro, sans e-mail. Il pourra se connecter à la boutique quand son e-mail sera ajouté dans Shopify.",
    );
  });

  it("signale un compte pro à terminer parmi les fiches reliées", () => {
    const linked = { uuid: UUID_LAC, kind: "company" as const, number: "A0153" };
    expect(view([card()], side([client({ link: linked })])).groups.relie[0]?.toFinish).toBe(true);
    expect(view([card()], side([client({ link: linked, proReady: true })])).groups.relie[0]?.toFinish).toBe(false);
    const person = card({ kind: "person", name: "Luc Favre" });
    expect(view([person], side([client({ link: { ...linked, kind: "person" } })])).groups.relie[0]?.toFinish).toBe(false);
  });

  it("dit qu'une fiche est mise de côté d'office ou à la main", () => {
    const cards = [card({ number: "1062", name: "Clients privés" }), card({ uuid: UUID_PARC, name: "Fournisseur" })];
    const rows = view(cards, side([], [UUID_PARC])).groups.ignore;
    expect(rows.map((row) => row.autoReason)).toEqual(["prives", null]);
  });

  it("montre à qui une fiche déjà reliée correspond", () => {
    const shopify = side([client({ link: { uuid: UUID_LAC, kind: "company", number: "A0153" } })]);
    expect(view([card()], shopify).groups.relie).toEqual([
      expect.objectContaining({ client: { customerId: "gid://shopify/Customer/1", name: "Paul Martin", email: "paul@exemple.ch", place: "1003 Lausanne", isPro: false, reasons: [] } }),
    ]);
  });
});

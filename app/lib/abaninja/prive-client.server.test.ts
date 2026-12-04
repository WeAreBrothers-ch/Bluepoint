import { describe, expect, it } from "vitest";
import { privateReceiver } from "./prive-client.server";
import { jsonResponse, scriptedFetch, testConfig } from "./test-support";

const PRIVATE_CARD = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const PRIVATE_ADDRESS = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWN_CARD = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const OWN_ADDRESS = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

function page(data: readonly object[], lastPage = 1) {
  return jsonResponse({ data, meta: { last_page: lastPage } });
}

const privateCustomers = { uuid: PRIVATE_CARD, customer_number: "1062", company_name: "Clients privés", addresses: [{ uuid: PRIVATE_ADDRESS }] };
const someCompany = { uuid: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", customer_number: "1001", company_name: "Restaurant du Lac", addresses: [{ uuid: OWN_ADDRESS }] };

/** Heure du test : chaque test a la sienne, pour ne jamais reprendre la fiche gardée par un autre. */
let clock = 0;
function later(): number {
  clock += 10 * 60 * 60 * 1000;
  return clock;
}

describe("destinataire de la facture d'un particulier", () => {
  it("sans fiche à lui : la société « Clients privés » (n° 1062), adresse comprise", async () => {
    const { fetchImpl, calls } = scriptedFetch([page([someCompany, privateCustomers])]);
    const result = await privateReceiver(testConfig(), null, { fetchImpl }, later());
    expect(result).toEqual({ ok: true, value: { receiver: { addressUuid: PRIVATE_ADDRESS, companyUuid: PRIVATE_CARD }, label: "« Clients privés »" } });
    expect(calls[0]?.url).toContain("/addresses/v2/companies");
  });

  it("reconnue à son nom si le numéro a changé, sur une page suivante", async () => {
    const renamed = { ...privateCustomers, customer_number: "2000", company_name: "Clients Prives" };
    const { fetchImpl, calls } = scriptedFetch([page([someCompany], 2), page([renamed], 2)]);
    const result = await privateReceiver(testConfig(), null, { fetchImpl }, later());
    expect(result).toMatchObject({ ok: true, value: { receiver: { companyUuid: PRIVATE_CARD } } });
    expect(calls).toHaveLength(2);
  });

  it("cherchée aussi parmi les personnes", async () => {
    const asPerson = { uuid: PRIVATE_CARD, customer_number: "1062", first_name: "Clients", last_name: "privés", addresses: [{ uuid: PRIVATE_ADDRESS }] };
    const { fetchImpl, calls } = scriptedFetch([page([someCompany]), page([asPerson])]);
    const result = await privateReceiver(testConfig(), null, { fetchImpl }, later());
    expect(result).toEqual({ ok: true, value: { receiver: { addressUuid: PRIVATE_ADDRESS, personUuid: PRIVATE_CARD }, label: "« Clients privés »" } });
    expect(calls[1]?.url).toContain("/addresses/v2/persons");
  });

  it("introuvable ou sans adresse : refus clair, aucune fiche créée", async () => {
    const missing = scriptedFetch([page([someCompany]), page([])]);
    expect(await privateReceiver(testConfig(), null, { fetchImpl: missing.fetchImpl }, later())).toMatchObject({ ok: false, error: { message: expect.stringContaining("introuvable") } });
    const noAddress = scriptedFetch([page([{ ...privateCustomers, addresses: [] }])]);
    expect(await privateReceiver(testConfig(), null, { fetchImpl: noAddress.fetchImpl }, later())).toMatchObject({ ok: false, error: { message: expect.stringContaining("adresse") } });
    expect([...missing.calls, ...noAddress.calls].every((call) => (call.init.method ?? "GET") === "GET")).toBe(true);
  });

  it("relue au plus une fois par heure", async () => {
    const now = later();
    const { fetchImpl, calls } = scriptedFetch([page([privateCustomers])]);
    await privateReceiver(testConfig(), null, { fetchImpl }, now);
    const again = await privateReceiver(testConfig(), null, { fetchImpl }, now + 60_000);
    expect(again.ok).toBe(true);
    expect(calls).toHaveLength(1);
  });

  it("client relié à sa propre fiche : la facture va à lui", async () => {
    const own = { uuid: OWN_CARD, first_name: "Damian", last_name: "Amherd", addresses: [{ uuid: OWN_ADDRESS }] };
    const { fetchImpl, calls } = scriptedFetch([page([own])]);
    const result = await privateReceiver(testConfig(), { uuid: OWN_CARD, kind: "person", number: "1500" }, { fetchImpl }, later());
    expect(result).toEqual({ ok: true, value: { receiver: { addressUuid: OWN_ADDRESS, personUuid: OWN_CARD }, label: "du client" } });
    expect(calls[0]?.url).toContain("/addresses/v2/persons");
  });

  it("sa fiche a disparu d'AbaNinja : « Clients privés » à la place", async () => {
    const { fetchImpl } = scriptedFetch([page([]), page([privateCustomers])]);
    const result = await privateReceiver(testConfig(), { uuid: OWN_CARD, kind: "person", number: "1500" }, { fetchImpl }, later());
    expect(result).toMatchObject({ ok: true, value: { receiver: { companyUuid: PRIVATE_CARD } } });
  });
});

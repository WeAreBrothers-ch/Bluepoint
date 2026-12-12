import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { success } from "../core/result";

const deps = vi.hoisted(() => ({ runAdminGraphql: vi.fn(), runAdminMutation: vi.fn(), eraseProRequestsOf: vi.fn() }));
vi.mock("../shopify/graphql.server", () => ({ runAdminGraphql: deps.runAdminGraphql, runAdminMutation: deps.runAdminMutation }));
vi.mock("../pros/repository.server", () => ({ eraseProRequestsOf: deps.eraseProRequestsOf }));
vi.mock("../core/logger.server", () => ({ logError: vi.fn(), logInfo: vi.fn() }));

const { handleDeleteClient } = await import("./delete.server");
const ADMIN = {} as AdminApiContext;
const SHOP = "test.myshopify.com";

function customer(counts: { orders: number | null; contacts: number | null }) {
  const count = (value: number | null) => (value === null ? null : { count: value });
  return success({
    customer: {
      displayName: "Café Fictif",
      numberOfOrders: "0",
      defaultEmailAddress: { emailAddress: "info@cafe-fictif.test" },
      companyContactProfiles: [{ id: "gid://shopify/CompanyContact/1", company: { id: "gid://shopify/Company/1", ordersCount: count(counts.orders), contactsCount: count(counts.contacts) } }],
    },
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  deps.runAdminMutation.mockResolvedValue(success({ userErrors: [] }));
  deps.eraseProRequestsOf.mockResolvedValue(1);
});

describe("suppression d'un client", () => {
  it("efface aussi ses demandes pro gardées dans l'app", async () => {
    deps.runAdminGraphql.mockResolvedValue(customer({ orders: 0, contacts: 1 }));
    expect(await handleDeleteClient(ADMIN, SHOP, "12")).toMatchObject({ ok: true, name: "Café Fictif" });
    expect(deps.eraseProRequestsOf).toHaveBeenCalledWith(SHOP, { id: "gid://shopify/Customer/12", email: "info@cafe-fictif.test" });
    expect(deps.runAdminMutation).toHaveBeenCalledTimes(2);
  });

  it("nombre de commandes de l'entreprise inconnu : rien n'est effacé", async () => {
    deps.runAdminGraphql.mockResolvedValue(customer({ orders: null, contacts: 1 }));
    expect(await handleDeleteClient(ADMIN, SHOP, "12")).toMatchObject({ ok: false });
    expect(deps.runAdminMutation).not.toHaveBeenCalled();
    expect(deps.eraseProRequestsOf).not.toHaveBeenCalled();
  });

  it("base en panne : le client reste, pour pouvoir réessayer", async () => {
    deps.runAdminGraphql.mockResolvedValue(customer({ orders: 2, contacts: 3 }));
    deps.eraseProRequestsOf.mockRejectedValue(new Error("panne"));
    expect(await handleDeleteClient(ADMIN, SHOP, "12")).toMatchObject({ ok: false });
    expect(deps.runAdminMutation).toHaveBeenCalledTimes(1);
  });
});

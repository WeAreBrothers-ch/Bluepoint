import { afterEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { ShopifyRequestError } from "../shopify/errors";

/** Shopify simulé : deux pages de clients ; la boutique peut refuser le B2B ou ralentir un appel. */

const shopify = vi.hoisted(() => ({ refuseB2b: false, failuresLeft: 0, calls: [] as string[] }));

vi.mock("../core/logger.server", () => ({ logInfo: vi.fn(), logError: vi.fn() }));
vi.mock("../shopify/graphql.server", async () => {
  const { directoryNode: node } = await import("./fixtures");
  return {
    runAdminGraphql: vi.fn(async (_admin: unknown, query: string, variables: { after: string | null }) => {
      const withB2b = query.includes("companyContactProfiles");
      shopify.calls.push(`${withB2b ? "b2b" : "simple"}:${variables.after ?? "debut"}`);
      if (withB2b && shopify.refuseB2b) return failure(new ShopifyRequestError("B2B refusé"));
      if (shopify.failuresLeft > 0) {
        shopify.failuresLeft -= 1;
        return failure(new ShopifyRequestError("Throttled"));
      }
      const first = variables.after === null;
      const id = first ? "gid://shopify/Customer/1" : "gid://shopify/Customer/2";
      return success({
        customers: {
          pageInfo: { hasNextPage: first, endCursor: first ? "page2" : null },
          nodes: [node({ id, ...(withB2b ? {} : { companyContactProfiles: undefined }) })],
        },
      });
    }),
  };
});

const { loadCustomerDirectory } = await import("./customer-directory.server");
const ADMIN = {} as Parameters<typeof loadCustomerDirectory>[0];

afterEach(() => {
  shopify.refuseB2b = false;
  shopify.failuresLeft = 0;
  shopify.calls = [];
  vi.useRealTimers();
});

describe("loadCustomerDirectory", () => {
  it("lit toutes les pages de clients", async () => {
    const result = await loadCustomerDirectory(ADMIN);
    expect(result.ok && result.value.entries.map((entry) => entry.id)).toEqual(["gid://shopify/Customer/1", "gid://shopify/Customer/2"]);
    expect(result.ok && result.value.complete).toBe(true);
  });

  it("redemande une page refusée après une pause", async () => {
    vi.useFakeTimers();
    shopify.failuresLeft = 2;
    const pending = loadCustomerDirectory(ADMIN);
    await vi.runAllTimersAsync();
    const result = await pending;
    expect(result.ok).toBe(true);
    expect(shopify.calls).toEqual(["b2b:debut", "b2b:debut", "b2b:debut", "b2b:page2"]);
  });

  it("relit sans les entreprises quand la boutique refuse le B2B", async () => {
    vi.useFakeTimers();
    shopify.refuseB2b = true;
    const pending = loadCustomerDirectory(ADMIN);
    await vi.runAllTimersAsync();
    const result = await pending;
    expect(result.ok && result.value.entries).toHaveLength(2);
    expect(result.ok && result.value.entries[0]?.companies).toEqual([]);
  });
});

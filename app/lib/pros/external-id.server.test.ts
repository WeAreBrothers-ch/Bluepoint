import { describe, expect, it } from "vitest";
import { companyExternalId } from "./external-id.server";

describe("identifiant externe d'une entreprise pro", () => {
  it("est un UUID, stable pour une demande et différent pour une autre", () => {
    expect(companyExternalId("cm123")).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(companyExternalId("cm123")).toBe(companyExternalId("cm123"));
    expect(companyExternalId("cm124")).not.toBe(companyExternalId("cm123"));
  });
});

import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { failure, success } from "../core/result";
import { orderNode } from "./fixtures";
import { orderToTask } from "./mapping";
import type { AgendaOrderNode } from "./query";
import type { DeliveryTask } from "./types";

const runAdminGraphql = vi.hoisted(() => vi.fn());
vi.mock("../shopify/graphql.server", () => ({ runAdminGraphql }));
vi.mock("../core/logger.server", () => ({ logError: vi.fn() }));

const { flagPaidWithoutCard } = await import("./card-check.server");
const ADMIN = {} as AdminApiContext;

function tasksOf(nodes: readonly AgendaOrderNode[]): DeliveryTask[] {
  return nodes.flatMap((node) => orderToTask(node) ?? []);
}

beforeEach(() => {
  runAdminGraphql.mockReset();
});

describe("rabais carte dans l'agenda", () => {
  it("signale une commande CARTE2 payée par TWINT", async () => {
    const node = orderNode({ discountCodes: ["CARTE2"] });
    const twint = { kind: "SALE", status: "SUCCESS", gateway: "shopify_payments", paymentDetails: { __typename: "LocalPaymentMethodsPaymentDetails" } };
    runAdminGraphql.mockResolvedValue(success({ nodes: [{ id: node.id, transactions: [twint] }] }));
    const [task] = await flagPaidWithoutCard(ADMIN, [node], tasksOf([node]));
    expect(task?.cardDiscountToCheck).toBe(true);
  });

  it("sans ce code : aucune lecture en plus", async () => {
    const node = orderNode();
    const [task] = await flagPaidWithoutCard(ADMIN, [node], tasksOf([node]));
    expect(task?.cardDiscountToCheck).toBe(false);
    expect(runAdminGraphql).not.toHaveBeenCalled();
  });

  it("Shopify muet : l'agenda s'affiche quand même", async () => {
    const node = orderNode({ discountCodes: ["CARTE2"] });
    runAdminGraphql.mockResolvedValue(failure(new Error("panne")));
    expect(await flagPaidWithoutCard(ADMIN, [node], tasksOf([node]))).toHaveLength(1);
  });
});

import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError } from "../core/logger.server";
import { paidWithoutCard, usedCardDiscount, type PaymentSource } from "../rabais/carte";
import { runAdminGraphql } from "../shopify/graphql.server";
import type { AgendaOrderNode } from "./query";
import type { DeliveryTask } from "./types";

/**
 * Rabais « paiement par carte » pris sur une commande payée autrement (TWINT, PayPal…) : signalé dans l'agenda.
 * Les paiements ne se lisent que pour les commandes qui utilisent ce code, rares : la requête de l'agenda
 * reste sous la limite de coût de Shopify.
 */

const CARD_PAYMENTS_QUERY = `#graphql
query PaiementsParCarte($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on Order { id transactions(first: 20) { kind status gateway paymentDetails { __typename } } }
  }
}`;

interface CardPaymentsData {
  readonly nodes: readonly ({ readonly id?: string; readonly transactions?: readonly PaymentSource[] } | null)[];
}

const MAX_ORDERS = 50;

async function ordersPaidWithoutCard(admin: AdminApiContext, ids: readonly string[]): Promise<ReadonlySet<string>> {
  const result = await runAdminGraphql<CardPaymentsData>(admin, CARD_PAYMENTS_QUERY, { ids });
  if (!result.ok) {
    logError("Moyens de paiement du rabais carte illisibles", result.error, { orders: ids.length });
    return new Set();
  }
  return new Set(result.value.nodes.flatMap((node) => (node?.id !== undefined && paidWithoutCard(node.transactions ?? []) ? [node.id] : [])));
}

export async function flagPaidWithoutCard(
  admin: AdminApiContext,
  nodes: readonly AgendaOrderNode[],
  tasks: readonly DeliveryTask[],
): Promise<readonly DeliveryTask[]> {
  const ids = [...new Set(nodes.filter((node) => usedCardDiscount(node.discountCodes)).map((node) => node.id))].slice(0, MAX_ORDERS);
  if (ids.length === 0) return tasks;
  const flagged = await ordersPaidWithoutCard(admin, ids);
  return tasks.map((task) => (flagged.has(task.orderId) ? { ...task, cardDiscountToCheck: true } : task));
}

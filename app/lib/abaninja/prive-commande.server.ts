import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { swissIsoDate } from "../agenda/dates";
import { parseLink, type AbaNinjaLink } from "../clients-abaninja/link";
import { logError } from "../core/logger.server";
import { failure, success, type Result } from "../core/result";
import { abaNinjaLinesOf } from "../factures/abaninja-lines";
import { invoicePaymentOf } from "../factures/order-payment";
import { fetchOrderForInvoice } from "../factures/shopify-order.server";
import { parseIsoDate } from "../metafields/definitions";
import { loadCompleteSettings } from "../reglages/settings.server";
import { runAdminGraphql } from "../shopify/graphql.server";
import type { OrderGid } from "../shopify/ids";
import { findQrBankAccount } from "./bank-accounts.server";
import type { AbaNinjaConfig } from "./config.server";
import type { AbaNinjaInvoiceInput } from "./invoice-input";
import { privateReceiver } from "./prive-client.server";
import { privateInvoiceBody, privatePayment, privateReference, type PrivateOrderFacts } from "./prive-plan";
import type { SalePayment } from "./vente-conversion-finish.server";
import { paidGatewayOf } from "./vente-paiement";
import type { SaleInvoiceBody } from "./vente-plan";

/**
 * Ce qu'il faut pour faire la facture payée d'un particulier : la commande lue dans Shopify (pour décider),
 * puis la facture et le paiement prêts à partir. Lecture seule : tout est vérifié AVANT de réserver la commande,
 * un refus ici ne laisse rien dans AbaNinja. Chaque refus est écrit pour Eliott.
 */

const PRIVATE_ORDER_QUERY = `#graphql
query FactureParticulier($id: ID!) {
  order(id: $id) {
    name
    tags
    displayFinancialStatus
    purchasingEntity { __typename }
    customer {
      tags
      abaninja: metafield(namespace: "$app", key: "abaninja") { value }
    }
  }
}`;

interface PrivateOrderData {
  readonly order: {
    readonly name: string;
    readonly tags: readonly string[];
    readonly displayFinancialStatus: string | null;
    readonly purchasingEntity: { readonly __typename: string } | null;
    readonly customer: { readonly tags: readonly string[]; readonly abaninja: { readonly value: string } | null } | null;
  } | null;
}

export interface PrivateOrder {
  readonly orderName: string;
  readonly facts: PrivateOrderFacts;
  /** Fiche AbaNinja du client (page « Clients AbaNinja »), s'il y est relié. */
  readonly link: AbaNinjaLink | null;
}

export interface PrivatePlan {
  readonly orderName: string;
  readonly reference: string;
  readonly invoice: SaleInvoiceBody;
  readonly payment: SalePayment;
}

export async function readPrivateOrder(admin: AdminApiContext, orderId: OrderGid): Promise<Result<PrivateOrder, Error>> {
  const result = await runAdminGraphql<PrivateOrderData>(admin, PRIVATE_ORDER_QUERY, { id: orderId });
  if (!result.ok) {
    logError("Facture AbaNinja d’un particulier : commande illisible", result.error, { orderId });
    return failure(new Error("Shopify ne répond pas pour le moment. Réessayez dans un instant."));
  }
  const order = result.value.order;
  if (order === null) return failure(new Error("Cette commande n’existe plus."));
  const facts: PrivateOrderFacts = {
    orderTags: order.tags,
    customerTags: order.customer?.tags ?? [],
    purchasingEntityType: order.purchasingEntity?.__typename ?? null,
    financialStatus: order.displayFinancialStatus,
  };
  return success({ orderName: order.name, facts, link: parseLink(order.customer?.abaninja?.value) });
}

/** La facture et le paiement, d'après la commande lue dans Shopify (mêmes lignes et même total que la facture de l'app). */
export async function planPrivateInvoice(admin: AdminApiContext, shop: string, orderId: OrderGid, now: Date): Promise<Result<PrivatePlan, Error>> {
  const [source, settings] = await Promise.all([fetchOrderForInvoice(admin, orderId), loadCompleteSettings(shop)]);
  if (!source.ok) return failure(new Error(source.error.message));
  if (settings === null) return failure(new Error("Les réglages de la boutique sont incomplets."));
  const payment = invoicePaymentOf(source.value.contact, swissIsoDate(now));
  if (payment.kind !== "payee") return failure(new Error("La commande n’est pas entièrement payée."));
  const orderName = source.value.order.name;
  const plannedDate = parseIsoDate(source.value.contact.dateSouhaitee?.value ?? "") ?? payment.paidOn;
  const lines = abaNinjaLinesOf(source.value.order, settings, { issueDate: payment.paidOn, deliveryDate: plannedDate });
  if (!lines.ok) return failure(new Error([lines.error.message, ...lines.error.details].join(" ")));
  const reference = privateReference(orderName);
  const invoice = privateInvoiceBody(lines.value, { reference, orderName, paidOn: payment.paidOn });
  if (!invoice.ok) return invoice;
  const paid = { paidOn: payment.paidOn, gateway: paidGatewayOf(source.value.contact.transactions) };
  return success({ orderName, reference, invoice: invoice.value, payment: privatePayment(lines.value, orderName, paid) });
}

/** La facture complète : destinataire (sa fiche, sinon « Clients privés ») et compte de la QR-facture. */
export async function completeInvoice(config: AbaNinjaConfig, plan: PrivatePlan, link: AbaNinjaLink | null): Promise<Result<AbaNinjaInvoiceInput, Error>> {
  const [receiver, bank] = await Promise.all([privateReceiver(config, link), findQrBankAccount(config)]);
  if (!receiver.ok) return failure(new Error(receiver.error.message));
  if (!bank.ok) return failure(new Error(`Le compte bancaire de la QR-facture est introuvable dans AbaNinja. ${bank.error.message}`));
  return success({ ...plan.invoice, receiver: receiver.value.receiver, bankAccountUuid: bank.value.uuid });
}

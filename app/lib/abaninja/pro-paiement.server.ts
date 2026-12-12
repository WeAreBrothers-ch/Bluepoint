import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { swissIsoDate } from "../agenda/dates";
import { logError, logInfo } from "../core/logger.server";
import { findInvoiceByOrder } from "../factures/repository.server";
import type { PaymentMethod } from "../factures/payment";
import { invoicePaymentOf } from "../factures/order-payment";
import { fetchOrderForInvoice } from "../factures/shopify-order.server";
import type { OrderGid } from "../shopify/ids";
import { readAbaNinjaConfig } from "./config.server";
import { interpretInvoiceStatus, todayInZurich } from "./invoice-status";
import { getInvoice } from "./invoices.server";
import { settleSalePayment, type SalePayment } from "./vente-conversion-finish.server";
import { paidGatewayOf, paymentTypeOf } from "./vente-paiement";
import { DIRECT_INVOICE_NOTE_STATE, findSale, type AbaNinjaSale } from "./vente-repository.server";

/**
 * Paiement reçu APRÈS la facture d'un pro faite dans AbaNinja : inscrit une seule fois (réservé en base avant).
 * Un virement n'est jamais inscrit ici : AbaNinja le reconnaît sur le relevé bancaire, il compterait deux fois.
 */

export type ProPaymentOutcome = { readonly kind: "rien" } | { readonly kind: "inscrit" } | { readonly kind: "echec"; readonly message: string };

const NOTHING: ProPaymentOutcome = { kind: "rien" };

type UnpaidSale = AbaNinjaSale & { readonly invoiceUuid: string };

/** La facture AbaNinja d'un pro dont l'app n'a encore inscrit aucun paiement ; null sinon. */
async function unpaidSale(orderId: string): Promise<UnpaidSale | null> {
  const found = await findSale(orderId);
  if (!found.ok) throw found.error;
  const row = found.value;
  if (row === null || row.isTest || row.noteState === DIRECT_INVOICE_NOTE_STATE || row.invoiceState !== "creee" || row.invoiceUuid === null || row.paymentState === "inscrit") return null;
  return { ...row, invoiceUuid: row.invoiceUuid };
}

async function settle(sale: UnpaidSale, payment: Omit<SalePayment, "amountChf">): Promise<ProPaymentOutcome> {
  const [invoice, config] = [await findInvoiceByOrder(sale.orderId), readAbaNinjaConfig()];
  if (invoice === null) return { kind: "echec", message: "La facture n’est pas dans l’app : inscrivez le paiement dans AbaNinja." };
  if (!config.ok) return { kind: "echec", message: config.error.message };
  const read = await getInvoice(config.value, sale.invoiceUuid);
  if (!read.ok) return { kind: "echec", message: `AbaNinja ne répond pas (${read.error.message}) : inscrivez le paiement de la facture ${invoice.number} à la main dans AbaNinja.` };
  const alreadyPaid = interpretInvoiceStatus(read.value, todayInZurich(new Date())) === "payee";
  const made = { uuid: sale.invoiceUuid, label: invoice.number, alreadyPaid };
  const unpaid = await settleSalePayment(config.value, sale, { ...payment, amountChf: invoice.totalCents / 100 }, made, {});
  if (unpaid !== null && !unpaid.ok) return { kind: "echec", message: [unpaid.error.message, ...unpaid.error.details].join(" ") };
  logInfo("Paiement d’un pro dans AbaNinja", { orderId: sale.orderId, dejaPayee: alreadyPaid });
  return { kind: "inscrit" };
}

/** Bouton « Le client a payé » : espèces et TWINT s'inscrivent ; la phrase à ajouter à la réponse, ou null. */
export async function proPaymentByHand(orderId: string, method: PaymentMethod, now: Date = new Date()): Promise<string | null> {
  try {
    const sale = await unpaidSale(orderId);
    if (sale === null) return null;
    if (method === "virement") return "Dans AbaNinja, le virement se note avec votre relevé bancaire.";
    const paymentType = method === "twint" ? "TWINT" : "CASH";
    const outcome = await settle(sale, { paymentDate: swissIsoDate(now), paymentType, info: `Commande ${sale.orderName} : payée en main propre.` });
    if (outcome.kind === "echec") return `Mais le paiement n’est pas dans AbaNinja. ${outcome.message}`;
    return "Le paiement est aussi inscrit dans AbaNinja.";
  } catch (error) {
    logError("Paiement d’un pro non inscrit dans AbaNinja", error, { orderId });
    return "Mais l’app n’a pas pu l’inscrire dans AbaNinja : faites-le à la main.";
  }
}

/** Commande payée en ligne après sa facture (webhook orders/paid) : carte, TWINT ou PayPal seulement. */
export async function proPaymentOnline(admin: AdminApiContext, orderId: OrderGid, now: Date = new Date()): Promise<ProPaymentOutcome> {
  const sale = await unpaidSale(orderId);
  if (sale === null) return NOTHING;
  const order = await fetchOrderForInvoice(admin, orderId);
  if (!order.ok) return { kind: "echec", message: order.error.message };
  const payment = invoicePaymentOf(order.value.contact, swissIsoDate(now));
  const gateway = paidGatewayOf(order.value.contact.transactions);
  const paymentType = paymentTypeOf(gateway);
  // « CASH » : noté à la main dans Shopify, donc déjà traité par le bouton (ou un virement, vu par AbaNinja).
  if (payment.kind !== "payee" || paymentType === "CASH") return NOTHING;
  return settle(sale, { paymentDate: payment.paidOn, paymentType, info: `Commande ${sale.orderName} payée sur Shopify (${gateway}).`.slice(0, 255) });
}

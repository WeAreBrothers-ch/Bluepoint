import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { swissIsoDate } from "../agenda/dates";
import { logError, logInfo } from "../core/logger.server";
import { findInvoiceByOrder } from "../factures/repository.server";
import type { PaymentMethod } from "../factures/payment";
import { invoicePaymentOf } from "../factures/order-payment";
import { fetchOrderForInvoice } from "../factures/shopify-order.server";
import type { OrderGid } from "../shopify/ids";
import { readAbaNinjaConfig, type AbaNinjaConfig } from "./config.server";
import { interpretInvoiceStatus, todayInZurich, type InvoiceReadState } from "./invoice-status";
import { getInvoice } from "./invoices.server";
import { amountLeft, proPaymentMeans, type ProPaymentMeans } from "./pro-paiement-regles";
import { settleSalePayment, type SalePayment } from "./vente-conversion-finish.server";
import { paidGatewayOf, paymentTypeOf } from "./vente-paiement";
import { DIRECT_INVOICE_NOTE_STATE, findSale, markPayment, type AbaNinjaSale } from "./vente-repository.server";

/**
 * Paiement reçu APRÈS la facture d'un pro faite dans AbaNinja : inscrit une seule fois (réservé en base avant).
 * Un virement n'est jamais inscrit ici : AbaNinja le reconnaît sur le relevé bancaire, il compterait deux fois.
 */

export type ProPaymentOutcome = { readonly kind: "rien" } | { readonly kind: "inscrit" } | { readonly kind: "echec"; readonly message: string };

const NOTHING: ProPaymentOutcome = { kind: "rien" };
const RETRY_PAYMENT = "La commande garde un bouton pour réessayer.";

type UnpaidSale = AbaNinjaSale & { readonly invoiceUuid: string };

/** La facture AbaNinja d'un pro dont l'app n'a encore inscrit aucun paiement ; null sinon. */
async function unpaidSale(orderId: string): Promise<UnpaidSale | null> {
  const found = await findSale(orderId);
  if (!found.ok) throw found.error;
  const row = found.value;
  if (row === null || row.isTest || row.noteState === DIRECT_INVOICE_NOTE_STATE || row.invoiceState !== "creee" || row.invoiceUuid === null || row.paymentState === "inscrit") return null;
  return { ...row, invoiceUuid: row.invoiceUuid };
}

interface OpenInvoice {
  readonly config: AbaNinjaConfig;
  readonly label: string;
  readonly totalChf: number;
  readonly state: InvoiceReadState;
  readonly openAmount: number | null;
}

/** La facture relue dans AbaNinja avant d'y inscrire quoi que ce soit, ou pourquoi elle n'a pas pu l'être. */
async function readInvoice(sale: UnpaidSale): Promise<OpenInvoice | string> {
  const [invoice, config] = [await findInvoiceByOrder(sale.orderId), readAbaNinjaConfig()];
  if (invoice === null) return "La facture n’est pas dans l’app : inscrivez le paiement dans AbaNinja.";
  if (!config.ok) return config.error.message;
  const read = await getInvoice(config.value, sale.invoiceUuid);
  if (!read.ok) return `AbaNinja ne répond pas (${read.error.message}).`;
  const state = interpretInvoiceStatus(read.value, todayInZurich(new Date()));
  return { config: config.value, label: invoice.number, totalChf: invoice.totalCents / 100, state, openAmount: read.value.openAmount };
}

function failed(message: string): ProPaymentOutcome {
  return { kind: "echec", message };
}

async function settle(sale: UnpaidSale, payment: Omit<SalePayment, "amountChf">): Promise<ProPaymentOutcome> {
  const invoice = await readInvoice(sale);
  if (typeof invoice === "string") return failed(invoice);
  const { config, label, state } = invoice;
  const amountChf = amountLeft(invoice, invoice.totalChf);
  if (amountChf === null) return failed(`La facture ${label} est déjà payée en partie, et AbaNinja ne dit pas combien il reste : inscrivez le reste à la main dans AbaNinja.`);
  const made = { uuid: sale.invoiceUuid, label, alreadyPaid: state === "payee", retryHint: "touchez « Vérifier le paiement » sur la commande" };
  const unpaid = await settleSalePayment(config, sale, { ...payment, amountChf }, made, {});
  if (unpaid !== null && !unpaid.ok) return failed([unpaid.error.message, ...unpaid.error.details].join(" "));
  logInfo("Paiement d’un pro dans AbaNinja", { orderId: sale.orderId, dejaPayee: made.alreadyPaid });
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
    if (outcome.kind === "echec") return `Mais le paiement n’est pas dans AbaNinja. ${outcome.message} ${RETRY_PAYMENT}`;
    return "Le paiement est aussi inscrit dans AbaNinja.";
  } catch (error) {
    logError("Paiement d’un pro non inscrit dans AbaNinja", error, { orderId });
    return `Mais l’app n’a pas pu l’inscrire dans AbaNinja. ${RETRY_PAYMENT}`;
  }
}

/** Commande payée en ligne après sa facture (webhook orders/paid) : carte, TWINT ou PayPal seulement. */
export async function proPaymentOnline(admin: AdminApiContext, orderId: OrderGid, now: Date = new Date()): Promise<ProPaymentOutcome> {
  const sale = await unpaidSale(orderId);
  if (sale === null) return NOTHING;
  const order = await fetchOrderForInvoice(admin, orderId);
  if (!order.ok) return failed(order.error.message);
  const payment = invoicePaymentOf(order.value.contact, swissIsoDate(now));
  const gateway = paidGatewayOf(order.value.contact.transactions);
  const paymentType = paymentTypeOf(gateway);
  // « CASH » : noté à la main dans Shopify, donc traité par le bouton (ou un virement, vu par AbaNinja).
  if (payment.kind !== "payee" || paymentType === "CASH") return NOTHING;
  return settle(sale, { paymentDate: payment.paidOn, paymentType, info: `Commande ${sale.orderName} payée sur Shopify (${gateway}).`.slice(0, 255) });
}

/** Virement, ou moyen que Shopify ne connaît pas : rien à inscrire, mais AbaNinja l'a peut-être déjà reçu. */
async function alreadyInAbaNinja(sale: UnpaidSale, means: Exclude<ProPaymentMeans, { kind: "a_inscrire" }>): Promise<ProPaymentOutcome> {
  const invoice = await readInvoice(sale);
  if (typeof invoice === "string") return failed(invoice);
  if (invoice.state !== "payee") {
    return failed(
      means.kind === "virement"
        ? `La facture ${invoice.label} n’est pas encore payée dans AbaNinja : le virement s’y note avec votre relevé bancaire.`
        : `La facture ${invoice.label} n’est pas encore payée dans AbaNinja, et Shopify ne dit pas comment le client a payé. Un virement s’y note avec votre relevé bancaire ; sinon, inscrivez le paiement dans AbaNinja.`,
    );
  }
  const marked = await markPayment(sale.orderId, "inscrit");
  return marked.ok ? { kind: "inscrit" } : failed("AbaNinja a bien le paiement, mais l’app n’a pas pu le noter. Réessayez dans un instant.");
}

/** Boutons « Inscrire le paiement » et « Vérifier le paiement » de la fiche commande. */
export async function checkProPayment(admin: AdminApiContext, orderId: OrderGid, now: Date = new Date()): Promise<ProPaymentOutcome> {
  const sale = await unpaidSale(orderId);
  if (sale === null) return NOTHING;
  const order = await fetchOrderForInvoice(admin, orderId);
  if (!order.ok) return failed(order.error.message);
  const { contact } = order.value;
  const payment = invoicePaymentOf(contact, swissIsoDate(now));
  if (payment.kind !== "payee") return failed("Cette commande n’est pas encore entièrement payée dans Shopify.");
  const means = proPaymentMeans(contact);
  if (means.kind !== "a_inscrire") return alreadyInAbaNinja(sale, means);
  return settle(sale, { paymentDate: payment.paidOn, paymentType: means.type, info: `Commande ${sale.orderName} payée (${paidGatewayOf(contact.transactions)}).`.slice(0, 255) });
}

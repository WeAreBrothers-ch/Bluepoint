import { invoicePaymentOf, type OrderPaymentFacts } from "../factures/order-payment";
import { PAYMENT_METHODS, paymentMethodTag } from "../factures/payment";
import type { IsoDate } from "../metafields/definitions";
import type { InvoiceReadState } from "./invoice-status";
import type { PaymentType } from "./payment-input";
import { paidGatewayOf, paymentTypeOf } from "./vente-paiement";

/**
 * Paiement de la facture d'un pro : que faut-il inscrire dans AbaNinja ? Logique pure.
 * Un virement ne s'inscrit jamais (AbaNinja le lit sur le relevé bancaire : il compterait deux fois), et un moyen
 * que Shopify ne connaît pas non plus : c'est peut-être un virement.
 */

export type ProPaymentMeans =
  | { readonly kind: "a_inscrire"; readonly type: PaymentType }
  | { readonly kind: "virement" }
  | { readonly kind: "inconnu" };

interface PaidOrder {
  readonly tags: readonly string[];
  readonly transactions: OrderPaymentFacts["transactions"];
}

const CASH_GATEWAY = /\bcash\b|esp[eè]ces/i;

/** Carte, TWINT ou PayPal d'après Shopify ; sinon le moyen noté par « Le client a payé » (étiquette, une seule). */
export function proPaymentMeans({ tags, transactions }: PaidOrder): ProPaymentMeans {
  const gateway = paidGatewayOf(transactions);
  const online = paymentTypeOf(gateway);
  if (online !== "CASH") return { kind: "a_inscrire", type: online };
  const [method, ...others] = PAYMENT_METHODS.filter((candidate) => tags.includes(paymentMethodTag(candidate)));
  if (method === undefined) return CASH_GATEWAY.test(gateway) ? { kind: "a_inscrire", type: "CASH" } : { kind: "inconnu" };
  if (others.length > 0) return { kind: "inconnu" };
  return method === "virement" ? { kind: "virement" } : { kind: "a_inscrire", type: method === "twint" ? "TWINT" : "CASH" };
}

/** Le moyen de paiement d'une commande payée ; null si elle ne l'est pas (ou pas entièrement). */
export function paidMeansOf(order: OrderPaymentFacts & { readonly tags: readonly string[] }, today: IsoDate): ProPaymentMeans | null {
  return invoicePaymentOf(order, today).kind === "payee" ? proPaymentMeans(order) : null;
}

/**
 * Le montant à inscrire : le total, ou ce qui reste si un acompte est déjà noté dans AbaNinja.
 * null : une partie est payée, mais AbaNinja ne dit pas combien il reste.
 */
export function amountLeft(read: { readonly state: InvoiceReadState; readonly openAmount: number | null }, totalChf: number): number | null {
  if (read.openAmount !== null && read.openAmount > 0 && read.openAmount < totalChf) return read.openAmount;
  return read.state === "partiellement_payee" ? null : totalChf;
}

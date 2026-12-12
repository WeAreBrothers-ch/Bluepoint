import type { InvoiceInput } from "@bluepoint/facture-qr";
import { success, type Result } from "../core/result";
import { isTestOrder } from "../factures/abaninja-lines";
import { isProOrder } from "../factures/pro-order";
import type { SalePayment } from "./vente-conversion-finish.server";
import { paymentTypeOf } from "./vente-paiement";
import { salePositions, swissDate } from "./vente-positions";
import type { SaleInvoiceBody } from "./vente-plan";

/**
 * Facture payée d'un particulier dans AbaNinja, pour la comptabilité : une par commande payée, faite dès le paiement.
 * Elle s'ajoute à ce que le client reçoit déjà (rien ne lui est envoyé). Fonctions pures ; chaque refus est écrit pour Eliott.
 */

/** Début de la référence des factures de particuliers : « BP-CMD-1039 ». */
const PRIVATE_INVOICE_PREFIX = "BP-CMD-";

/** Statut Shopify d'une commande entièrement payée. */
const PAID_STATUS = "PAID";

/** Ce qu'il faut savoir de la commande pour décider. */
export interface PrivateOrderFacts {
  readonly orderTags: readonly string[];
  readonly customerTags: readonly string[];
  /** Type de `purchasingEntity` Shopify (« PurchasingCompany » pour un acheteur d'entreprise). */
  readonly purchasingEntityType: string | null;
  readonly financialStatus: string | null;
}

/** Le paiement tel que Shopify l'a noté. */
export interface PrivatePaid {
  /** Jour du paiement, en Suisse (AAAA-MM-JJ). */
  readonly paidOn: string;
  /** Moyen de paiement Shopify (« shopify_payments », « paypal », « manual »…). */
  readonly gateway: string;
}

/** Pourquoi la commande n'a pas de facture de particulier dans AbaNinja ; null : elle en a une. */
export function privateInvoiceSkip(facts: PrivateOrderFacts): string | null {
  if (isTestOrder(facts.orderTags, facts.customerTags)) return "c’est une commande d’essai : sa facture naît de son bon de livraison AbaNinja.";
  if (isProOrder(facts)) return "c’est la commande d’un professionnel : sa facture naît de son bon de livraison.";
  if (facts.financialStatus !== PAID_STATUS) return "la commande n’est pas encore entièrement payée.";
  return null;
}

/** « #1039 » → « BP-CMD-1039 » (seuls les chiffres, lettres et tirets restent). */
export function privateReference(orderName: string): string {
  return `${PRIVATE_INVOICE_PREFIX}${orderName.replace(/[^A-Za-z0-9-]/g, "")}`;
}

/** Nom de l'acheteur, pour retrouver sa facture parmi celles de « Clients privés ». */
function buyerOf(input: InvoiceInput): string {
  return input.buyer.company === undefined ? input.buyer.name : `${input.buyer.name} (${input.buyer.company})`;
}

/** La facture, datée et échue le jour du paiement, aux mêmes lignes que la facture de l'app. */
export function privateInvoiceBody(
  input: InvoiceInput,
  meta: { readonly reference: string; readonly orderName: string; readonly paidOn: string },
): Result<SaleInvoiceBody, Error> {
  const positions = salePositions(input);
  if (!positions.ok) return positions;
  const paidDay = swissDate(meta.paidOn);
  return success({
    reference: meta.reference,
    title: `Facture ${meta.orderName} · ${buyerOf(input)}`.slice(0, 75),
    currencyCode: "CHF",
    invoiceDate: meta.paidOn,
    dueDate: meta.paidOn,
    pricesIncludeVat: true,
    terms: `Payée le ${paidDay}.`,
    publicNotes: `Commande ${meta.orderName} de ${buyerOf(input)}, payée le ${paidDay}.`,
    positions: positions.value,
  });
}

/** Le paiement à inscrire : tout le montant de la commande, le jour où Shopify l'a encaissé. */
export function privatePayment(input: InvoiceInput, orderName: string, paid: PrivatePaid): SalePayment {
  return {
    amountChf: input.totalCents / 100,
    paymentDate: paid.paidOn,
    paymentType: paymentTypeOf(paid.gateway),
    info: `Commande ${orderName} payée sur Shopify (${paid.gateway}).`.slice(0, 255),
  };
}

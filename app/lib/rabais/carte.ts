/**
 * Rabais « paiement par carte tout de suite » : 2 % en plus du prix pro, seulement si le client paie par carte au moment
 * de la commande sur le site. Un paiement plus tard (facture à 30 jours, virement, espèces, TWINT…) n'y donne pas droit.
 * Le rabais est un code de réduction Shopify réservé au marché « Pros », les comptes d'entreprise (voir README, « Rabais carte »).
 */

export const CARD_DISCOUNT_PERCENT = 2;
export const CARD_DISCOUNT_CODE = "CARTE2";

/** Phrase courte, la même partout où le rabais est annoncé. */
export const CARD_DISCOUNT_SENTENCE = `${CARD_DISCOUNT_PERCENT} % de rabais en plus si vous payez par carte tout de suite, au moment de la commande.`;

export function usedCardDiscount(codes: readonly string[]): boolean {
  return codes.some((code) => code.trim().toUpperCase() === CARD_DISCOUNT_CODE);
}

export interface PaymentSource {
  readonly kind: string;
  readonly status: string;
  readonly gateway: string | null;
  readonly paymentDetails: { readonly __typename: string } | null;
}

const PAYMENT_KINDS: ReadonlySet<string> = new Set(["SALE", "CAPTURE", "AUTHORIZATION"]);

/**
 * Vrai si la commande a été payée, mais jamais par carte (TWINT, PayPal, noté à la main…). Apple Pay et Google Pay
 * sont des cartes pour Shopify. Un paiement Shopify sans détail reste dans le doute : on n'accuse pas le client.
 */
export function paidWithoutCard(transactions: readonly PaymentSource[]): boolean {
  const paid = transactions.filter((payment) => PAYMENT_KINDS.has(payment.kind) && payment.status === "SUCCESS");
  const maybeCard = ({ paymentDetails, gateway }: PaymentSource): boolean =>
    paymentDetails === null ? gateway === "shopify_payments" : paymentDetails.__typename === "CardPaymentDetails";
  return paid.length > 0 && !paid.some(maybeCard);
}

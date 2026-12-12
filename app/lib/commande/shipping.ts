import { DELIVERY_MODE_LABELS, type DeliveryMode } from "../metafields/definitions";

/**
 * Frais de livraison d'une commande par téléphone, comme sur le site (pros et particuliers) : camion ou Poste
 * 20 CHF, offerts dès 24 bouteilles par la remise automatique Shopify « Livraison offerte dès 4 cartons »,
 * retrait au dépôt gratuit. Un changement de tarif se fait aussi dans le marché « Switzerland » et dans le thème.
 */

export const SHIPPING_CENTS = 2000;
export const FREE_SHIPPING_BOTTLES = 24;

export interface ShippingLineInput {
  readonly title: string;
  readonly priceWithCurrency: { readonly amount: string; readonly currencyCode: "CHF" };
}

/** Ligne de livraison de la commande provisoire, au plein tarif : Shopify la rend gratuite dès 24 bouteilles. */
export function shippingLineFor(mode: DeliveryMode): ShippingLineInput | null {
  if (mode === "retrait") return null;
  return { title: DELIVERY_MODE_LABELS[mode], priceWithCurrency: { amount: (SHIPPING_CENTS / 100).toFixed(2), currencyCode: "CHF" } };
}

/** Frais affichés tant que Shopify n'a pas calculé la commande. */
export function expectedShippingCents(mode: DeliveryMode, bottles: number): number {
  return mode === "retrait" || bottles === 0 || bottles >= FREE_SHIPPING_BOTTLES ? 0 : SHIPPING_CENTS;
}

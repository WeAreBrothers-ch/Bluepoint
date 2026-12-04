import type { AbaNinjaSale } from "@prisma/client";
import { frenchTypography } from "./trial-typography";

/**
 * Ce que la fiche commande dit de la facture payée d'un particulier dans AbaNinja (pour la comptabilité),
 * et la réponse à son bouton. Logique pure : la fiche l'affiche telle quelle.
 */

export const PRIVATE_INVOICE_INTENT = "facture-particulier";
export const PRIVATE_INVOICE_BUTTON = "Faire la facture AbaNinja";

export interface PrivateInvoiceView {
  readonly text: string;
  readonly tone: "success" | "info" | "warning" | "critical";
  /** Afficher « Faire la facture AbaNinja » (créer, réessayer ou reprendre le paiement). */
  readonly canAct: boolean;
}

export interface PrivateInvoiceActionResult {
  readonly intent: typeof PRIVATE_INVOICE_INTENT;
  readonly ok: boolean;
  readonly message: string;
}

/** Au-delà, une facture ou un paiement « en cours » n'avance plus : l'app s'est arrêtée en route. */
const STUCK_AFTER_MS = 2 * 60 * 1000;

function shown(text: string, tone: PrivateInvoiceView["tone"], canAct = false): PrivateInvoiceView {
  return { text: frenchTypography(text), tone, canAct };
}

function stillFresh(sale: AbaNinjaSale, now: Date): boolean {
  return now.getTime() - sale.updatedAt.getTime() < STUCK_AFTER_MS;
}

function toCheck(sale: AbaNinjaSale): PrivateInvoiceView {
  return shown(`Facture AbaNinja à vérifier : cherchez la référence ${sale.reference} dans AbaNinja. Si la facture n’y est pas, faites-la à la main.`, "warning");
}

function madeInvoice(sale: AbaNinjaSale, now: Date): PrivateInvoiceView {
  const invoice = sale.invoiceNumber === null ? `La facture ${sale.reference}` : `La facture ${sale.invoiceNumber}`;
  switch (sale.paymentState) {
    case "inscrit":
      return shown(`${invoice} est faite et payée dans AbaNinja.`, "success");
    case "incertain":
      return stillFresh(sale, now)
        ? shown(`${invoice} est faite dans AbaNinja, son paiement est en cours d’inscription…`, "info")
        : shown(`${invoice} est faite dans AbaNinja, mais son paiement est à vérifier : inscrivez-le à la main s’il manque.`, "warning");
    default:
      return shown(`${invoice} est faite dans AbaNinja, mais son paiement n’y est pas encore. Touchez « ${PRIVATE_INVOICE_BUTTON} » pour l’inscrire.`, "warning", true);
  }
}

/**
 * `sale` : la ligne de la facture directe de la commande (null s'il n'y en a pas) ;
 * `concerned` : commande payée d'un particulier, qui doit avoir sa facture dans AbaNinja.
 */
export function privateInvoiceView(sale: AbaNinjaSale | null, concerned: boolean, now: Date): PrivateInvoiceView | null {
  if (sale === null) {
    return concerned
      ? shown(`Pas encore de facture dans AbaNinja pour cette commande. Si vous ne l’y avez pas faite à la main, touchez « ${PRIVATE_INVOICE_BUTTON} ».`, "info", true)
      : null;
  }
  switch (sale.invoiceState) {
    case null:
      return shown(`La facture AbaNinja n’a pas pu être faite. Touchez « ${PRIVATE_INVOICE_BUTTON} » pour réessayer et voir pourquoi.`, "critical", true);
    case "en_cours":
      return stillFresh(sale, now) ? shown("Facture AbaNinja en cours…", "info") : toCheck(sale);
    case "creee":
      return madeInvoice(sale, now);
    default:
      return toCheck(sale);
  }
}

export function privateInvoiceAnswer(ok: boolean, message: string): PrivateInvoiceActionResult {
  return { intent: PRIVATE_INVOICE_INTENT, ok, message: frenchTypography(message) };
}

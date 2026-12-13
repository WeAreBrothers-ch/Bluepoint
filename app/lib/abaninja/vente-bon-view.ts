import type { AbaNinjaSale } from "@prisma/client";
import type { ProPaymentMeans } from "./pro-paiement-regles";
import { frenchTypography } from "./trial-typography";
import { NOTE_TOO_LATE } from "./vente-bon-plan";
import { CHECK_PAYMENT, CREATE_NOTE, RECORD_PAYMENT, UNLOCK, type SaleNoteButton } from "./vente-bon-boutons";
import { doubtOf, minutesBeforeUnlock } from "./vente-doute";
import { noteCheckHint, NOTE_ERASE_HINT, saleCheckHint } from "./vente-errors";

/** Ce que la fiche commande dit du bon de livraison AbaNinja, et le bouton à y proposer. Logique pure. */

export interface SaleNoteView {
  readonly text: string;
  readonly tone: "success" | "info" | "warning" | "critical";
  /** Le bouton du bandeau ; null : rien à toucher. */
  readonly button: SaleNoteButton | null;
}

/** La commande, vue de sa fiche. */
export interface SaleNoteOrder {
  readonly isTest: boolean;
  /** Vraie commande d'un pro : elle a son bon et sa facture dans AbaNinja. */
  readonly isPro: boolean;
  /** Déjà facturée par l'app (ou essai livré avant les bons) : pas de bon, pas de bouton. */
  readonly tooLate: boolean;
  /** Comment la commande a été payée ; null : pas (entièrement) payée. */
  readonly payment: ProPaymentMeans | null;
}

/** Commande d'un pro facturée par l'app (rabais…) : la comptabilité doit quand même la voir. */
const INVOICED_BY_APP = "La facture de cette commande est faite par l’app, pas dans AbaNinja : reportez-la dans AbaNinja pour la comptabilité.";

/** Au-delà, un bon ou une facture « en cours » n'avance plus : la création s'est arrêtée en route. */
const STUCK_AFTER_MS = 2 * 60 * 1000;

function shown(text: string, tone: SaleNoteView["tone"], button: SaleNoteButton | null = null): SaleNoteView {
  return { text: frenchTypography(text), tone, button };
}

/** « Débloquer », une demi-heure après le doute (jamais pour un essai : il s'efface). */
function unlockButton(sale: AbaNinjaSale, now: Date): SaleNoteButton | null {
  return doubtOf(sale) !== null && minutesBeforeUnlock(sale, now) === 0 ? UNLOCK : null;
}

function toCheck(sale: AbaNinjaSale, now: Date): SaleNoteView {
  return shown(`Bon de livraison à vérifier dans AbaNinja (référence ${sale.reference}). ${noteCheckHint(sale.isTest)}`, "warning", unlockButton(sale, now));
}

function stillFresh(since: Date, now: Date): boolean {
  return now.getTime() - since.getTime() < STUCK_AFTER_MS;
}

/** La facture née du bon est en doute (en cours, incertaine, ou paiement en cours ou pas sûr) ; null si rien ne l'est. */
function invoiceDoubt(sale: AbaNinjaSale, now: Date): SaleNoteView | null {
  if (sale.invoiceState === "en_cours" && stillFresh(sale.updatedAt, now)) return shown("Facture en cours…", "info");
  if (sale.invoiceState === "en_cours" || sale.invoiceState === "incertaine") {
    return shown(`Facture à vérifier dans AbaNinja (référence ${sale.reference}). ${saleCheckHint(sale.isTest)}`, "warning", unlockButton(sale, now));
  }
  if (sale.paymentState !== "incertain") return null;
  const invoice = sale.invoiceNumber === null ? "la facture" : `la facture ${sale.invoiceNumber}`;
  // Réservé juste avant l'envoi : pendant l'inscription, le dire à la main ferait un deuxième paiement.
  if (stillFresh(sale.updatedAt, now)) return shown(`Paiement de ${invoice} en cours d’inscription dans AbaNinja…`, "info");
  return shown(`Paiement de ${invoice} à vérifier dans AbaNinja : inscrivez-le à la main s’il manque, avant de l’envoyer.`, "warning", sale.isTest ? null : CHECK_PAYMENT);
}

function madeNote(sale: AbaNinjaSale): SaleNoteView {
  return sale.noteNumber === null
    ? shown(`Bon de livraison fait dans AbaNinja (référence ${sale.reference}).`, "success")
    : shown(`Bon de livraison n° ${sale.noteNumber} dans AbaNinja.`, "success");
}

/** Commande d'un pro payée, mais son paiement n'est pas noté dans AbaNinja par l'app : à dire, sinon le client serait relancé. */
function paymentMissing(made: string, payment: ProPaymentMeans): SaleNoteView {
  switch (payment.kind) {
    case "a_inscrire":
      return shown(`${made} Le client a payé, mais le paiement n’est pas encore dans AbaNinja.`, "warning", RECORD_PAYMENT);
    case "virement":
      return shown(`${made} Payée par virement : il se note dans AbaNinja avec votre relevé bancaire.`, "success", CHECK_PAYMENT);
    default:
      return shown(`${made} Le client a payé, mais Shopify ne dit pas comment. Un virement se note dans AbaNinja avec votre relevé bancaire ; sinon, inscrivez le paiement dans AbaNinja.`, "info", CHECK_PAYMENT);
  }
}

function converted(sale: AbaNinjaSale, order: SaleNoteOrder): SaleNoteView {
  const note = sale.noteNumber === null ? "Bon de livraison" : `Bon de livraison n° ${sale.noteNumber}`;
  const invoice = sale.invoiceNumber === null ? "facture" : `facture ${sale.invoiceNumber}`;
  const made = `${note} réglé : ${invoice} faite dans AbaNinja.`;
  const unrecorded = !sale.isTest && sale.paymentState === null && order.payment !== null;
  return unrecorded ? paymentMissing(made, order.payment) : shown(made, "success");
}

function noNoteYet(order: SaleNoteOrder): SaleNoteView | null {
  if (!order.isTest && !order.isPro) return null;
  if (order.tooLate) return shown(order.isTest ? NOTE_TOO_LATE : INVOICED_BY_APP, "info");
  return shown("Pas encore de bon de livraison dans AbaNinja. Touchez « Créer le bon de livraison » : s’il ne peut pas se faire, l’app dit pourquoi.", "info", CREATE_NOTE);
}

/** Un client d'essai resté dans AbaNinja est supprimé par le nouvel essai ; sans nouvel essai possible, par l'effacement. */
function refusedNote(sale: AbaNinjaSale, order: SaleNoteOrder): SaleNoteView {
  const left = "Le bon de livraison n’a pas pu être fait et son client d’essai est resté dans AbaNinja.";
  const clientLeft = sale.isTest && sale.companyUuid !== null;
  if (clientLeft && order.tooLate) return shown(`${left} ${NOTE_ERASE_HINT}`, "critical");
  if (clientLeft) return shown(`${left} Touchez « Créer le bon de livraison » pour réessayer : l’app supprime d’abord ce client.`, "critical", CREATE_NOTE);
  if (order.tooLate) return shown(sale.isTest ? NOTE_TOO_LATE : INVOICED_BY_APP, "info");
  return shown("Le bon de livraison n’a pas pu être fait. Touchez « Créer le bon de livraison » pour réessayer et voir pourquoi.", "critical", CREATE_NOTE);
}

export function saleNoteView(sale: AbaNinjaSale | null, order: SaleNoteOrder, now: Date): SaleNoteView | null {
  if (sale === null) return noNoteYet(order);
  switch (sale.noteState) {
    case "en_cours":
      return stillFresh(sale.createdAt, now) ? shown("Bon de livraison en cours dans AbaNinja…", "info") : toCheck(sale, now);
    case "cree":
      return invoiceDoubt(sale, now) ?? madeNote(sale);
    case "converti":
      return invoiceDoubt(sale, now) ?? converted(sale, order);
    case "refuse":
      return refusedNote(sale, order);
    case "annule":
      return shown("Bon de livraison annulé dans AbaNinja.", "info");
    default:
      return toCheck(sale, now);
  }
}

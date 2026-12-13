import type { AbaNinjaSale } from "@prisma/client";
import { RESOLVE_AFTER_MS } from "./trial-policy";

/**
 * Vraie commande d'un pro dont le bon ou la facture est en doute dans AbaNinja (pas de réponse claire, ou création
 * arrêtée en route). Une demi-heure plus tard, AbaNinja a fini de toute façon : « Débloquer » devient possible.
 */

/** État du « bon » d'une vente facturée directement, sans bon de livraison (facture payée d'un particulier). */
export const DIRECT_INVOICE_NOTE_STATE = "sans_bon";

type DoubtfulSale = Pick<AbaNinjaSale, "isTest" | "noteState" | "invoiceState" | "updatedAt">;

const UNSURE_NOTES: ReadonlySet<string> = new Set(["en_cours", "incertain"]);
const UNSURE_INVOICES: ReadonlySet<string> = new Set(["en_cours", "incertaine"]);

/** La pièce en doute ; null si rien ne l'est (ou si c'est un essai : lui s'efface sur « Connexion AbaNinja »). */
export function doubtOf(sale: DoubtfulSale): "bon" | "facture" | null {
  if (sale.isTest || sale.noteState === DIRECT_INVOICE_NOTE_STATE) return null;
  if (sale.invoiceState === null) return UNSURE_NOTES.has(sale.noteState) ? "bon" : null;
  return UNSURE_INVOICES.has(sale.invoiceState) ? "facture" : null;
}

/** Minutes à attendre avant « Débloquer » ; 0 : c'est possible. */
export function minutesBeforeUnlock(sale: Pick<AbaNinjaSale, "updatedAt">, now: Date): number {
  return Math.max(0, Math.ceil((RESOLVE_AFTER_MS - (now.getTime() - sale.updatedAt.getTime())) / 60_000));
}

/** Commande annulée alors qu'une pièce existe (ou peut exister) dans AbaNinja : quoi y regarder ; null sinon. */
export function leftAfterCancel(sale: AbaNinjaSale | null): string | null {
  if (sale === null || sale.isTest) return null;
  if (sale.invoiceState !== null) {
    const invoice = sale.invoiceNumber === null ? `La facture de référence ${sale.reference}` : `Sa facture ${sale.invoiceNumber}`;
    return `${invoice} a été faite dans AbaNinja : vérifiez qu’elle y est bien annulée.`;
  }
  const noteLeft = sale.noteState === "cree" || UNSURE_NOTES.has(sale.noteState);
  return noteLeft ? `Vérifiez dans AbaNinja que son bon de livraison (référence ${sale.reference}) est bien annulé.` : null;
}

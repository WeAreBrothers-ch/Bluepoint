import { frenchTypography } from "./trial-typography";
import type { SaleNoteOutcome } from "./vente-bon-types";

/** Les boutons du bandeau AbaNinja d'une commande de pro ou d'essai, et la réponse à chacun. Logique pure. */

export const SALE_NOTE_INTENT = "bon-creer";
export const UNLOCK_INTENT = "vente-debloquer";
export const PRO_PAYMENT_INTENT = "paiement-inscrire";

const INTENTS = [SALE_NOTE_INTENT, UNLOCK_INTENT, PRO_PAYMENT_INTENT] as const;
export type SaleNoteIntent = (typeof INTENTS)[number];

export interface SaleNoteButton {
  readonly intent: SaleNoteIntent;
  readonly label: string;
}

export const CREATE_NOTE: SaleNoteButton = { intent: SALE_NOTE_INTENT, label: "Créer le bon de livraison" };
export const UNLOCK: SaleNoteButton = { intent: UNLOCK_INTENT, label: "Débloquer" };
export const RECORD_PAYMENT: SaleNoteButton = { intent: PRO_PAYMENT_INTENT, label: "Inscrire le paiement" };
export const CHECK_PAYMENT: SaleNoteButton = { intent: PRO_PAYMENT_INTENT, label: "Vérifier le paiement" };

export interface SaleNoteActionResult {
  readonly intent: SaleNoteIntent;
  readonly ok: boolean;
  readonly message: string;
}

export function isSaleNoteIntent(value: unknown): value is SaleNoteIntent {
  return typeof value === "string" && (INTENTS as readonly string[]).includes(value);
}

export function answer(intent: SaleNoteIntent, ok: boolean, message: string): SaleNoteActionResult {
  return { intent, ok, message: frenchTypography(message) };
}

export function saleNoteActionResult(outcome: SaleNoteOutcome): SaleNoteActionResult {
  switch (outcome.kind) {
    case "cree":
      return answer(SALE_NOTE_INTENT, true, outcome.noteNumber === null ? "Bon de livraison fait dans AbaNinja." : `Bon de livraison n° ${outcome.noteNumber} fait dans AbaNinja.`);
    case "deja_fait":
      return answer(SALE_NOTE_INTENT, true, "Cette commande a déjà son bon de livraison.");
    case "pas_concernee":
      return answer(SALE_NOTE_INTENT, false, "Seules les commandes des pros ont un bon de livraison dans AbaNinja.");
    default:
      return answer(SALE_NOTE_INTENT, false, outcome.message);
  }
}

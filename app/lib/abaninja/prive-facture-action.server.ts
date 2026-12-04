import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError } from "../core/logger.server";
import { parseGid } from "../shopify/ids";
import { ensurePrivatePaidInvoice, type PrivateInvoiceOutcome } from "./prive-facture-commande.server";
import { privateInvoiceAnswer, PRIVATE_INVOICE_INTENT, type PrivateInvoiceActionResult } from "./prive-facture-view";

/** Bouton « Faire la facture AbaNinja » de la fiche commande : jamais d'exception, toujours une phrase pour Eliott. */

export function isPrivateInvoiceIntent(value: unknown): value is typeof PRIVATE_INVOICE_INTENT {
  return value === PRIVATE_INVOICE_INTENT;
}

function answerOf(outcome: PrivateInvoiceOutcome): PrivateInvoiceActionResult {
  switch (outcome.kind) {
    case "faite":
      return privateInvoiceAnswer(true, outcome.number === null ? "Facture faite et payée dans AbaNinja." : `Facture ${outcome.number} faite et payée dans AbaNinja.`);
    case "deja_faite":
      return privateInvoiceAnswer(true, "Cette commande a déjà sa facture payée dans AbaNinja.");
    case "en_cours":
      return privateInvoiceAnswer(false, "La facture est déjà en train de se faire. Attendez une minute, puis rechargez la page.");
    case "pas_concernee":
      return privateInvoiceAnswer(false, `Pas de facture AbaNinja pour cette commande : ${outcome.reason}`);
    default:
      return privateInvoiceAnswer(false, outcome.message);
  }
}

export async function handlePrivateInvoiceAction(admin: AdminApiContext, shop: string, form: FormData): Promise<PrivateInvoiceActionResult> {
  const raw = form.get("orderId");
  const orderId = typeof raw === "string" ? parseGid(raw, "Order") : null;
  if (orderId === null) return privateInvoiceAnswer(false, "Cette commande n’existe pas.");
  try {
    return answerOf(await ensurePrivatePaidInvoice(admin, shop, orderId));
  } catch (error) {
    logError("Bouton « Faire la facture AbaNinja » : échec", error, { orderId });
    return privateInvoiceAnswer(false, "La facture AbaNinja n’a pas pu être faite. Réessayez dans un instant.");
  }
}

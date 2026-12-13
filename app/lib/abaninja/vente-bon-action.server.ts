import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError } from "../core/logger.server";
import { parseGid, type OrderGid } from "../shopify/ids";
import { checkProPayment } from "./pro-paiement.server";
import { answer, PRO_PAYMENT_INTENT, SALE_NOTE_INTENT, saleNoteActionResult, UNLOCK_INTENT, type SaleNoteActionResult, type SaleNoteIntent } from "./vente-bon-boutons";
import { createSaleNoteForOrder } from "./vente-bon.server";
import { unlockSale } from "./vente-debloquer.server";

/** Boutons du bandeau AbaNinja de la fiche commande : jamais d'exception, toujours une phrase pour Eliott. */

const FAILED: Readonly<Record<SaleNoteIntent, string>> = {
  [SALE_NOTE_INTENT]: "Le bon de livraison n’a pas pu être fait. Réessayez dans un instant.",
  [UNLOCK_INTENT]: "La commande n’a pas pu être débloquée. Réessayez dans un instant.",
  [PRO_PAYMENT_INTENT]: "Le paiement n’a pas pu être vérifié. Réessayez dans un instant.",
};

async function recordPayment(admin: AdminApiContext, orderId: OrderGid): Promise<SaleNoteActionResult> {
  const outcome = await checkProPayment(admin, orderId);
  if (outcome.kind === "echec") return answer(PRO_PAYMENT_INTENT, false, outcome.message);
  return answer(PRO_PAYMENT_INTENT, true, outcome.kind === "inscrit" ? "Le paiement est dans AbaNinja." : "Il n’y a pas de paiement à inscrire.");
}

export async function handleSaleNoteAction(admin: AdminApiContext, shop: string, intent: SaleNoteIntent, form: FormData): Promise<SaleNoteActionResult> {
  const raw = form.get("orderId");
  const orderId = typeof raw === "string" ? parseGid(raw, "Order") : null;
  if (orderId === null) return answer(intent, false, "Cette commande n’existe pas.");
  try {
    if (intent === UNLOCK_INTENT) return await unlockSale(shop, orderId);
    if (intent === PRO_PAYMENT_INTENT) return await recordPayment(admin, orderId);
    return saleNoteActionResult(await createSaleNoteForOrder(admin, shop, orderId));
  } catch (error) {
    logError("Bouton AbaNinja de la commande : échec", error, { orderId, intent });
    return answer(intent, false, FAILED[intent]);
  }
}

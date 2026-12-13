import { logError, logInfo } from "../core/logger.server";
import type { OrderGid } from "../shopify/ids";
import { readAbaNinjaConfig } from "./config.server";
import { getDeliveryNote } from "./delivery-notes.server";
import { isGoneDocument } from "./invoice-status";
import { answer, UNLOCK_INTENT, type SaleNoteActionResult } from "./vente-bon-boutons";
import { doubtOf, minutesBeforeUnlock } from "./vente-doute";
import { releaseUnsureInvoice, releaseUnsureSale } from "./vente-debloquer-repository.server";
import { findSale, type AbaNinjaSale } from "./vente-repository.server";

/**
 * « Débloquer » : sortir du doute une vraie commande de pro. La facture en doute se juge sur son bon, relu dans
 * AbaNinja : pas « converti », la facture n'existe pas et peut se refaire. Un bon en doute n'a pas d'identifiant :
 * la personne a regardé dans AbaNinja. Rien n'est créé ni supprimé dans AbaNinja ici.
 */

const CONVERTED = "converted";
/** Les états d'un bon qui n'a sûrement pas encore de facture ; tout autre état laisse la commande bloquée. */
const NOT_CONVERTED: ReadonlySet<string> = new Set(["draft", "open", "sent"]);
const CHANGED = "La commande a changé entre-temps. Rechargez la page.";

function done(message: string): SaleNoteActionResult {
  return answer(UNLOCK_INTENT, true, message);
}

function refused(message: string): SaleNoteActionResult {
  return answer(UNLOCK_INTENT, false, message);
}

/** Tout reprendre au bon : la ligne disparaît, « Créer le bon de livraison » revient. */
async function startOver(sale: AbaNinjaSale): Promise<SaleNoteActionResult> {
  const released = await releaseUnsureSale(sale.orderId, sale.updatedAt);
  if (!released.ok) throw released.error;
  if (!released.value) return refused(CHANGED);
  logInfo("Commande d’un pro débloquée : bon à refaire", { orderId: sale.orderId, reference: sale.reference });
  return done("C’est débloqué. Touchez « Créer le bon de livraison ».");
}

async function unlockInvoice(sale: AbaNinjaSale): Promise<SaleNoteActionResult> {
  const config = readAbaNinjaConfig();
  if (!config.ok) return refused(config.error.message);
  if (sale.noteUuid === null) return startOver(sale);
  const note = await getDeliveryNote(config.value, sale.noteUuid);
  if (!note.ok) return note.error.code === "introuvable" ? startOver(sale) : refused(`AbaNinja n’a pas donné le bon de livraison. ${note.error.message}`);
  if (isGoneDocument(note.value)) return startOver(sale);
  if (note.value.status === CONVERTED) {
    return refused(
      `La facture existe bien dans AbaNinja (référence ${sale.reference}), mais l’app ne peut pas la reprendre : envoyez-la depuis AbaNinja. Pour que l’app la refasse, supprimez cette facture et son bon dans AbaNinja, puis touchez de nouveau « Débloquer ».`,
    );
  }
  if (!NOT_CONVERTED.has(note.value.status)) {
    return refused(`AbaNinja donne un état inattendu pour ce bon (« ${note.value.status} ») : l’app ne débloque rien, pour ne pas faire deux factures. Regardez la référence ${sale.reference} dans AbaNinja.`);
  }
  const released = await releaseUnsureInvoice(sale.orderId, sale.updatedAt);
  if (!released.ok) throw released.error;
  if (!released.value) return refused(CHANGED);
  logInfo("Commande d’un pro débloquée : facture à refaire", { orderId: sale.orderId, reference: sale.reference });
  return done("C’est débloqué : la facture n’existe pas dans AbaNinja. Touchez « Faire la facture ».");
}

export async function unlockSale(shop: string, orderId: OrderGid, now: Date = new Date()): Promise<SaleNoteActionResult> {
  try {
    const found = await findSale(orderId);
    if (!found.ok) throw found.error;
    const sale = found.value;
    const doubt = sale === null || sale.shop !== shop ? null : doubtOf(sale);
    if (sale === null || doubt === null) return refused("Il n’y a rien à débloquer. Rechargez la page.");
    const minutes = minutesBeforeUnlock(sale, now);
    if (minutes > 0) return refused(`AbaNinja a peut-être encore du travail en cours. Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""}.`);
    return doubt === "bon" ? await startOver(sale) : await unlockInvoice(sale);
  } catch (error) {
    logError("Déblocage d’une commande de pro impossible", error, { orderId });
    return refused("La base de l’application ne répond pas. Réessayez dans un instant.");
  }
}

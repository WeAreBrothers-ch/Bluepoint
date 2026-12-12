import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { findSale } from "../abaninja/vente-repository.server";
import { logError, logInfo } from "../core/logger.server";
import type { OrderGid } from "../shopify/ids";
import { proInvoiceComesFromAbaNinja } from "./abaninja-pro.server";
import { followsNote } from "./abaninja-route.server";
import { ensureReceipt } from "./generate.server";
import { receiptSkipReason } from "./pro-order";
import { fetchReceiptFacts } from "./receipt-query";
import { emailInvoice } from "./send.server";

/**
 * La facture naît d'AbaNinja à la livraison : pas de reçu de l'app, il ferait une deuxième facture. Base illisible :
 * pas de reçu non plus. Seule une commande qu'AbaNinja ne sait pas recevoir (rabais carte…) garde son reçu ici.
 */
async function abaNinjaReason(admin: AdminApiContext, shop: string, orderId: OrderGid): Promise<string | null> {
  const sale = await findSale(orderId);
  if (!sale.ok) {
    logError("Reçu pro : vente AbaNinja illisible", sale.error, { orderId });
    return "vente AbaNinja illisible, la facture se fera à la livraison";
  }
  if (followsNote(sale.value, shop)) return "sa facture naît de son bon de livraison AbaNinja";
  return (await proInvoiceComesFromAbaNinja(admin, shop, orderId)) ? "sa facture se fera dans AbaNinja à la livraison" : null;
}

/**
 * Reçu pro : quand un professionnel paie sa commande en ligne (webhook orders/paid), l'app crée
 * la facture acquittée et l'envoie par e-mail, seulement si AbaNinja ne sait pas recevoir sa commande (rabais carte).
 * Les autres commandes de pros (et celles d'essai) ont leur facture dans AbaNinja, née du bon à la livraison.
 * Idempotent : Shopify peut renvoyer le même webhook, et on n'envoie le reçu qu'à sa création.
 * Un échec est journalisé sans bloquer le webhook ; le reçu reste envoyable depuis « Factures ».
 */
export async function issueReceiptOnPayment(admin: AdminApiContext, shop: string, orderId: OrderGid): Promise<void> {
  const facts = await fetchReceiptFacts(admin, orderId);
  if (!facts.ok) {
    logError("Reçu pro : lecture de la commande impossible", facts.error, { orderId, code: facts.error.code });
    return;
  }
  const skipped = receiptSkipReason(facts.value) ?? (await abaNinjaReason(admin, shop, orderId));
  if (skipped !== null) {
    logInfo(`Reçu pro ignoré : ${skipped}`, { orderId });
    return;
  }
  const receipt = await ensureReceipt(admin, shop, orderId, facts.value.plannedDeliveryDate);
  if (!receipt.ok) {
    logError("Reçu pro non créé", receipt.error, { orderId, code: receipt.error.code });
    return;
  }
  if (!receipt.value.created) return;
  const { invoice } = receipt.value;
  const sent = await emailInvoice(admin, shop, invoice.id);
  if (!sent.ok) {
    logError("Reçu pro créé mais e-mail non envoyé", sent.error, { orderId, number: invoice.number, code: sent.error.code });
    return;
  }
  logInfo("Reçu pro envoyé", { orderId, number: invoice.number });
}

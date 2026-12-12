import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import { schedulePrivateInvoice, scheduleProPayment } from "../lib/abaninja/vente-bon-schedule.server";
import { logError, logInfo } from "../lib/core/logger.server";
import { issueReceiptOnPayment } from "../lib/factures/receipt.server";
import { readOrderPaid } from "../lib/webhooks/payloads";

/**
 * Commande payée : facture payée dans AbaNinja pour les particuliers, paiement inscrit sur la facture AbaNinja
 * d'un pro déjà livré (après la réponse) ; reçu pro de l'app si AbaNinja ne sait pas recevoir la commande (rabais). On répond toujours 200 : une erreur est journalisée, le reçu reste
 * possible depuis « Factures » et la facture AbaNinja depuis la fiche de la commande.
 */
export const action = async ({ request }: ActionFunctionArgs): Promise<Response> => {
  const { shop, topic, payload, admin } = await authenticate.webhook(request);

  try {
    const orderId = readOrderPaid(payload);
    if (orderId === null) {
      logError("Webhook orders/paid illisible", new Error("Charge utile inattendue"), { shop });
      return new Response(null, { status: 200 });
    }
    logInfo("Webhook reçu", { topic, shop, orderId });
    if (admin === undefined) {
      logError("Webhook sans session : reçu pro et facture AbaNinja impossibles", new Error("Session absente"), { shop });
      return new Response(null, { status: 200 });
    }
    // Lancée d'abord : un reçu pro qui échoue n'empêche jamais la facture d'un particulier.
    schedulePrivateInvoice(admin, shop, orderId);
    scheduleProPayment(admin, orderId);
    await issueReceiptOnPayment(admin, shop, orderId);
  } catch (error) {
    logError("Échec du traitement du webhook orders/paid", error, { shop });
  }
  return new Response(null, { status: 200 });
};

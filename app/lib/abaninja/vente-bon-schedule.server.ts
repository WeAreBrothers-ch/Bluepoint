import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { waitUntil } from "@vercel/functions";
import { logError, logInfo } from "../core/logger.server";
import type { OrderGid } from "../shopify/ids";
import { ensurePrivatePaidInvoice, type PrivateInvoiceOutcome } from "./prive-facture-commande.server";
import { proPaymentOnline } from "./pro-paiement.server";
import { createSaleNoteForOrder } from "./vente-bon.server";
import { cancelSaleNote } from "./vente-bon-suivi.server";

/**
 * Le bon se fait (ou s'annule), et la facture payée d'un particulier aussi, APRÈS la réponse au webhook : Shopify attend une réponse rapide, AbaNinja
 * peut prendre plusieurs secondes. La plateforme garde la fonction en vie jusqu'à la fin ; une erreur est
 * journalisée, jamais relancée (la fiche commande dit alors où en est le bon).
 */

interface Outcome {
  readonly kind: string;
  /** Raison d'un refus ou d'un doute, gardée dans le journal. */
  readonly message?: string;
}

function runAfterResponse(work: () => Promise<Outcome>, done: string, failed: string, orderId: OrderGid): void {
  const task = work()
    .then((outcome) => {
      logInfo(done, outcome.message === undefined ? { orderId, outcome: outcome.kind } : { orderId, outcome: outcome.kind, message: outcome.message });
    })
    .catch((error: unknown) => {
      logError(failed, error, { orderId });
    });
  waitUntil(task);
}

export function scheduleSaleNote(admin: AdminApiContext, shop: string, orderId: OrderGid): void {
  runAfterResponse(() => createSaleNoteForOrder(admin, shop, orderId), "Bon de livraison AbaNinja à l’arrivée de la commande", "Bon de livraison AbaNinja non fait", orderId);
}

export function scheduleSaleNoteCancel(shop: string, orderId: OrderGid): void {
  runAfterResponse(() => cancelSaleNote(shop, orderId), "Bon de livraison AbaNinja à l’annulation de la commande", "Bon de livraison AbaNinja non annulé", orderId);
}

function loggedPrivate(outcome: PrivateInvoiceOutcome): Outcome {
  switch (outcome.kind) {
    case "pas_concernee":
      return { kind: outcome.kind, message: outcome.reason };
    case "echec":
      return { kind: outcome.kind, message: outcome.message };
    case "faite":
    case "deja_faite":
      return { kind: outcome.kind, message: outcome.number ?? "numéro pas encore connu" };
    default:
      return { kind: outcome.kind };
  }
}

/** Commande payée : facture payée dans AbaNinja si c'est un particulier (la fonction décide). */
export function schedulePrivateInvoice(admin: AdminApiContext, shop: string, orderId: OrderGid): void {
  runAfterResponse(
    async () => loggedPrivate(await ensurePrivatePaidInvoice(admin, shop, orderId)),
    "Facture AbaNinja d’un particulier au paiement",
    "Facture AbaNinja d’un particulier non faite",
    orderId,
  );
}

/** Commande d'un pro payée en ligne après sa facture : le paiement s'inscrit dans AbaNinja (la fonction décide). */
export function scheduleProPayment(admin: AdminApiContext, orderId: OrderGid): void {
  runAfterResponse(() => proPaymentOnline(admin, orderId), "Paiement AbaNinja d’un pro", "Paiement AbaNinja d’un pro non inscrit", orderId);
}

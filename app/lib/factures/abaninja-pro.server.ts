import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { isProContact, staysInApp } from "../abaninja/pro-plan";
import { saleInputOf, loadSaleOrder } from "../abaninja/vente-bon-source.server";
import { createSaleNoteForOrder } from "../abaninja/vente-bon.server";
import { findSale } from "../abaninja/vente-repository.server";
import { logError, logInfo } from "../core/logger.server";
import { failure, type Result } from "../core/result";
import type { OrderGid } from "../shopify/ids";
import type { AbaNinjaSaleContext } from "./abaninja-facture.server";
import { abaNinjaLinesOf } from "./abaninja-lines";
import { ensureAbaNinjaSaleInvoice, type SalePaid } from "./abaninja-vente.server";
import type { EnsuredInvoice } from "./ensured";
import { InvoiceError } from "./errors";

/**
 * Vraie commande d'un pro livrée sans bon dans AbaNinja (client relié après coup, AbaNinja en panne à l'arrivée…) :
 * le bon se fait maintenant, puis la facture en naît. Jamais de facture BluePoint à la place : il y en aurait deux.
 * null : la commande n'est pas celle d'un pro, ou AbaNinja ne sait pas la recevoir (rabais…) : facture de l'app.
 */

const WAITING = "La livraison est bien notée. Ensuite, touchez « Faire la facture » sur la commande.";

function waiting(message: string): Result<never, InvoiceError> {
  return failure(new InvoiceError("abaninja_echec", [message, WAITING]));
}

export async function ensureProViaAbaNinja(admin: AdminApiContext, ctx: AbaNinjaSaleContext, paid: SalePaid | null): Promise<Result<EnsuredInvoice, InvoiceError> | null> {
  if (!isProContact(ctx.source.contact)) return null;
  const lines = abaNinjaLinesOf(ctx.source.order, ctx.settings, { issueDate: ctx.issueDate, deliveryDate: ctx.deliveryDate });
  if (!lines.ok) return lines;
  const reason = staysInApp(lines.value, ctx.source.contact);
  if (reason !== null) {
    logInfo("Commande d’un pro facturée par l’app", { orderId: ctx.orderId, reason });
    return null;
  }
  const note = await createSaleNoteForOrder(admin, ctx.shop, ctx.orderId, ctx.now);
  if (note.kind === "refuse" || note.kind === "incertain") return waiting(note.message);
  const sale = await findSale(ctx.orderId);
  if (!sale.ok || sale.value === null) {
    logError("Vente AbaNinja illisible après son bon", sale.ok ? new Error("Ligne absente") : sale.error, { orderId: ctx.orderId });
    return failure(new InvoiceError("erreur_interne"));
  }
  return ensureAbaNinjaSaleInvoice(sale.value, ctx, paid);
}

/**
 * Commande d'un pro payée avant la livraison : sa facture naîtra-t-elle d'AbaNinja ? Illisible : oui par prudence
 * (pas de reçu de l'app, jamais deux factures ; la facture se fait de toute façon à la livraison).
 */
export async function proInvoiceComesFromAbaNinja(admin: AdminApiContext, shop: string, orderId: OrderGid): Promise<boolean> {
  const order = await loadSaleOrder(admin, orderId);
  if (!order.ok) return true;
  if (!isProContact(order.value.source.contact)) return false;
  const input = await saleInputOf(shop, order.value, new Date());
  return input.ok && staysInApp(input.value, order.value.source.contact) === null;
}

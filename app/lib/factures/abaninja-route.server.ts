import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { paidGatewayOf } from "../abaninja/vente-paiement";
import { DIRECT_INVOICE_NOTE_STATE, findSale, type AbaNinjaSale } from "../abaninja/vente-repository.server";
import { logError } from "../core/logger.server";
import { failure, type Result } from "../core/result";
import { ensureAbaNinjaTestInvoice, type AbaNinjaSaleContext } from "./abaninja-facture.server";
import { goesToAbaNinja } from "./abaninja-lines";
import { ensureProViaAbaNinja } from "./abaninja-pro.server";
import { ensureAbaNinjaSaleInvoice, type SalePaid } from "./abaninja-vente.server";
import type { EnsuredInvoice } from "./ensured";
import { InvoiceError } from "./errors";
import type { InvoicePayment } from "./order-payment";

/** La vente a un bon dans AbaNinja (même à vérifier) : sa facture en naît, jamais une deuxième à côté. */
export function followsNote(row: AbaNinjaSale | null, shop: string): row is AbaNinjaSale {
  return row !== null && row.shop === shop && row.noteState !== "refuse" && row.noteState !== DIRECT_INVOICE_NOTE_STATE;
}

/**
 * Aiguillage vers AbaNinja (null : la facture BluePoint habituelle) :
 * - la commande a un bon : la facture naît de ce bon, même si ses étiquettes ont changé depuis ;
 * - facture directe d'un particulier déjà faite dans AbaNinja pour la comptabilité : le client garde celle de l'app ;
 * - commande d'essai sans bon et à payer : facture directe d'essai dans AbaNinja ;
 * - vraie commande d'un pro sans bon : le bon se fait maintenant, puis sa facture.
 */
export async function ensureViaAbaNinja(admin: AdminApiContext, ctx: AbaNinjaSaleContext, payment: InvoicePayment): Promise<Result<EnsuredInvoice, InvoiceError> | null> {
  if (payment.kind === "bloquee") return null;
  const sale = await findSale(ctx.orderId);
  if (!sale.ok) {
    logError("Vente AbaNinja illisible", sale.error, { orderId: ctx.orderId });
    return failure(new InvoiceError("erreur_interne"));
  }
  const paid: SalePaid | null = payment.kind === "payee" ? { paidOn: payment.paidOn, gateway: paidGatewayOf(ctx.source.contact.transactions) } : null;
  if (sale.value?.noteState === DIRECT_INVOICE_NOTE_STATE) return null;
  if (followsNote(sale.value, ctx.shop)) return ensureAbaNinjaSaleInvoice(sale.value, ctx, paid);
  if (goesToAbaNinja(ctx.source)) return payment.kind === "a_payer" ? ensureAbaNinjaTestInvoice(ctx) : null;
  return ensureProViaAbaNinja(admin, ctx, paid);
}

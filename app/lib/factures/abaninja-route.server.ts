import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { proPaymentOnline } from "../abaninja/pro-paiement.server";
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

const BECAME_TEST =
  "Cette commande porte l’étiquette « fictif », mais son bon de livraison est un vrai bon dans AbaNinja. Si c’est une vraie commande, enlevez l’étiquette dans Shopify. Si c’est un essai, annulez la commande : son bon s’annule aussi.";

/** Étiquetée « fictif » après son vrai bon : pas de vraie facture pour un essai. Une facture déjà née se termine. */
function becameTest(row: AbaNinjaSale, ctx: AbaNinjaSaleContext): boolean {
  return !row.isTest && row.invoiceState === null && goesToAbaNinja(ctx.source);
}

type Ensured = Result<EnsuredInvoice, InvoiceError> | null;

/** Payée en ligne pendant que la facture se faisait : le webhook ne l'a pas encore trouvée, le paiement s'inscrit ici. */
async function withLatePayment(admin: AdminApiContext, ctx: AbaNinjaSaleContext, paid: SalePaid | null, ensured: Ensured): Promise<Ensured> {
  if (paid !== null || ensured === null || !ensured.ok) return ensured;
  try {
    const late = await proPaymentOnline(admin, ctx.orderId, ctx.now);
    if (late.kind === "echec") logError("Paiement d’un pro arrivé pendant sa facture : non inscrit", new Error(late.message), { orderId: ctx.orderId });
  } catch (error) {
    logError("Paiement d’un pro arrivé pendant sa facture : illisible", error, { orderId: ctx.orderId });
  }
  return ensured;
}

/**
 * Aiguillage vers AbaNinja (null : la facture BluePoint habituelle) :
 * - la commande a un bon : la facture naît de ce bon, même si ses étiquettes ont changé depuis ;
 * - facture directe d'un particulier déjà faite dans AbaNinja pour la comptabilité : le client garde celle de l'app ;
 * - commande d'essai sans bon et à payer : facture directe d'essai dans AbaNinja ;
 * - vraie commande d'un pro sans bon : le bon se fait maintenant, puis sa facture.
 */
export async function ensureViaAbaNinja(admin: AdminApiContext, ctx: AbaNinjaSaleContext, payment: InvoicePayment): Promise<Ensured> {
  if (payment.kind === "bloquee") return null;
  const sale = await findSale(ctx.orderId);
  if (!sale.ok) {
    logError("Vente AbaNinja illisible", sale.error, { orderId: ctx.orderId });
    return failure(new InvoiceError("erreur_interne"));
  }
  const paid: SalePaid | null = payment.kind === "payee" ? { paidOn: payment.paidOn, gateway: paidGatewayOf(ctx.source.contact.transactions) } : null;
  if (sale.value?.noteState === DIRECT_INVOICE_NOTE_STATE) return null;
  if (followsNote(sale.value, ctx.shop)) {
    if (becameTest(sale.value, ctx)) return failure(new InvoiceError("abaninja_echec", [BECAME_TEST]));
    return withLatePayment(admin, ctx, paid, await ensureAbaNinjaSaleInvoice(sale.value, ctx, paid));
  }
  if (goesToAbaNinja(ctx.source)) return payment.kind === "a_payer" ? ensureAbaNinjaTestInvoice(ctx) : null;
  return withLatePayment(admin, ctx, paid, await ensureProViaAbaNinja(admin, ctx, paid));
}

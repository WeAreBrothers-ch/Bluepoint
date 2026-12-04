import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError } from "../core/logger.server";
import type { OrderGid } from "../shopify/ids";
import { readAbaNinjaConfig, type AbaNinjaConfig } from "./config.server";
import { completeInvoice, planPrivateInvoice, readPrivateOrder, type PrivateOrder, type PrivatePlan } from "./prive-commande.server";
import { createPrivateInvoice, finishPrivateInvoice, type PrivateOutcome } from "./prive-facture.server";
import { privateInvoiceSkip } from "./prive-plan";
import { claimDirectInvoice, DIRECT_INVOICE_NOTE_STATE, findSale, type AbaNinjaSale } from "./vente-repository.server";

/**
 * Facture payée d'un particulier dans AbaNinja, au paiement (webhook) ou par le bouton de la fiche commande.
 * Rejouable : une facture déjà faite est reprise là où elle s'est arrêtée (paiement à inscrire), jamais refaite ;
 * une facture en doute n'est jamais recréée (c'est à vérifier dans AbaNinja). Jamais d'exception.
 */

export type PrivateInvoiceOutcome =
  | { readonly kind: "faite"; readonly number: string | null }
  | { readonly kind: "deja_faite"; readonly number: string | null }
  | { readonly kind: "pas_concernee"; readonly reason: string }
  | { readonly kind: "en_cours" }
  | { readonly kind: "echec"; readonly message: string };

type MadeSale = AbaNinjaSale & { readonly invoiceUuid: string };

type RowState = { readonly kind: "nouvelle" } | { readonly kind: "reprendre"; readonly sale: MadeSale } | PrivateInvoiceOutcome;

const DATABASE_DOWN = "La base de l’application ne répond pas. Réessayez dans un instant.";

function notMade(message: string): PrivateInvoiceOutcome {
  return { kind: "echec", message: `La facture AbaNinja n’est pas faite. ${message}` };
}

function outcomeOf(result: PrivateOutcome): PrivateInvoiceOutcome {
  return result.ok ? { kind: "faite", number: result.value.number } : { kind: "echec", message: [result.error.message, ...result.error.details].join(" ") };
}

/** Où en est la ligne de la commande dans la base. */
function rowState(row: AbaNinjaSale | null, shop: string): RowState {
  if (row === null) return { kind: "nouvelle" };
  if (row.shop !== shop) return { kind: "pas_concernee", reason: "elle relève d’une autre boutique." };
  if (row.noteState !== DIRECT_INVOICE_NOTE_STATE) return { kind: "pas_concernee", reason: "elle a un bon de livraison AbaNinja : sa facture en naîtra." };
  const { invoiceState, invoiceUuid } = row;
  if (invoiceState === null) return { kind: "nouvelle" };
  if (invoiceState === "creee" && invoiceUuid !== null) {
    return row.paymentState === "inscrit" ? { kind: "deja_faite", number: row.invoiceNumber } : { kind: "reprendre", sale: { ...row, invoiceUuid } };
  }
  if (invoiceState === "en_cours") return { kind: "en_cours" };
  return { kind: "echec", message: `La facture ${row.reference} est à vérifier dans AbaNinja : si elle n’y est pas, faites-la à la main.` };
}

/** Réserve la commande, puis crée la facture : un seul appelant la crée, même si le webhook et le bouton partent ensemble. */
async function makeInvoice(config: AbaNinjaConfig, shop: string, orderId: OrderGid, order: PrivateOrder, plan: PrivatePlan): Promise<PrivateInvoiceOutcome> {
  const input = await completeInvoice(config, plan, order.link);
  if (!input.ok) return notMade(input.error.message);
  const claim = await claimDirectInvoice({ shop, orderId, orderName: plan.orderName, reference: plan.reference, isTest: false });
  if (!claim.ok) {
    logError("Facture AbaNinja d’un particulier : commande non réservée", claim.error, { orderId });
    return notMade(DATABASE_DOWN);
  }
  if (!claim.value.claimed) {
    const again = rowState(claim.value.sale, shop);
    return again.kind === "nouvelle" || again.kind === "reprendre" ? { kind: "en_cours" } : again;
  }
  return outcomeOf(await createPrivateInvoice(config, claim.value.sale, input.value, plan.payment));
}

export async function ensurePrivatePaidInvoice(admin: AdminApiContext, shop: string, orderId: OrderGid, now: Date = new Date()): Promise<PrivateInvoiceOutcome> {
  const order = await readPrivateOrder(admin, orderId);
  if (!order.ok) return notMade(order.error.message);
  const skipped = privateInvoiceSkip(order.value.facts);
  if (skipped !== null) return { kind: "pas_concernee", reason: skipped };
  const found = await findSale(orderId);
  if (!found.ok) {
    logError("Facture AbaNinja d’un particulier : vente illisible", found.error, { orderId });
    return notMade(DATABASE_DOWN);
  }
  const state = rowState(found.value, shop);
  if (state.kind !== "nouvelle" && state.kind !== "reprendre") return state;
  const config = readAbaNinjaConfig();
  if (!config.ok) return notMade(config.error.message);
  const plan = await planPrivateInvoice(admin, shop, orderId, now);
  if (!plan.ok) return notMade(plan.error.message);
  if (state.kind === "reprendre") return outcomeOf(await finishPrivateInvoice(config.value, state.sale, plan.value.payment));
  return makeInvoice(config.value, shop, orderId, order.value, plan.value);
}

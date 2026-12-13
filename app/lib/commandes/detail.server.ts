import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { swissIsoDate } from "../agenda/dates";
import { loadPaymentTerms } from "../agenda/payment-terms.server";
import type { InvoiceRef } from "../agenda/types";
import { privateInvoiceView, type PrivateInvoiceView } from "../abaninja/prive-facture-view";
import { paidMeansOf } from "../abaninja/pro-paiement-regles";
import { privateInvoiceSkip } from "../abaninja/prive-plan";
import { frenchTypography } from "../abaninja/trial-typography";
import { tooLateForNote } from "../abaninja/vente-bon-plan";
import { saleNoteView, type SaleNoteOrder, type SaleNoteView } from "../abaninja/vente-bon-view";
import { leftAfterCancel } from "../abaninja/vente-doute";
import { DIRECT_INVOICE_NOTE_STATE, findSale, type AbaNinjaSale } from "../abaninja/vente-repository.server";
import { logError } from "../core/logger.server";
import type { Result } from "../core/result";
import { isTestOrder } from "../factures/abaninja-lines";
import { isProOrder } from "../factures/pro-order";
import { findInvoiceByOrder, listInvoices } from "../factures/repository.server";
import { channelsByCustomer, invoiceShortcuts } from "../factures/shortcuts.server";
import type { IsoDate } from "../metafields/definitions";
import { loadCompleteSettings } from "../reglages/settings.server";
import { runAdminGraphql } from "../shopify/graphql.server";
import { grantedScopes } from "../shopify/access.server";
import { loadCatalog } from "../commande/reads.server";
import type { ProductOption } from "../commande/types";
import { changeRules, type ChangeRules } from "./change";
import { ORDER_EDIT_SCOPE } from "./change.server";
import { ORDER_DETAIL_QUERY, toOrderDetail, type OrderDetail, type OrderDetailNode } from "./detail";

/** Données de la fiche commande (`/app/commandes/:id`, id numérique de Shopify). */

/** « Modifier les vins » et « Annuler la commande » : ce qui est permis, et les vins à proposer. */
export interface OrderChangeData {
  readonly rules: ChangeRules;
  /** Vins en vente, chargés seulement si la commande peut être modifiée. */
  readonly products: readonly ProductOption[];
  readonly truncated: boolean;
}

export interface OrderPageData {
  readonly detail: OrderDetail | null;
  readonly change: OrderChangeData | null;
  readonly invoice: InvoiceRef | null;
  /** Bon de livraison AbaNinja (commandes des pros et d'essai) ; null si la commande n'en a pas besoin. */
  readonly saleNote: SaleNoteView | null;
  /** Facture payée d'un particulier dans AbaNinja (comptabilité) ; null si la commande n'en a pas besoin. */
  readonly privateInvoice: PrivateInvoiceView | null;
  readonly today: IsoDate;
  /** Message simple si la commande n'a pas pu être lue. */
  readonly problem: string | null;
}

export async function loadOrderPage(admin: AdminApiContext, shop: string, numericId: string, now: Date): Promise<OrderPageData> {
  const today = swissIsoDate(now);
  const base = { today, change: null, saleNote: null, privateInvoice: null };
  if (!/^\d+$/.test(numericId)) return { ...base, detail: null, invoice: null, problem: "Cette commande n’existe pas." };
  const orderId = `gid://shopify/Order/${numericId}`;
  const result = await runAdminGraphql<{ readonly order: OrderDetailNode | null }>(admin, ORDER_DETAIL_QUERY, { id: orderId });
  if (!result.ok) {
    logError("Fiche commande illisible", result.error, { orderId });
    return { ...base, detail: null, invoice: null, problem: "Shopify ne répond pas pour le moment. Rechargez la page dans un instant." };
  }
  const node = result.value.order;
  if (node === null) return { ...base, detail: null, invoice: null, problem: "Cette commande n’existe plus." };

  const [terms, stored, settings, sale] = await Promise.all([
    node.displayFinancialStatus === "PENDING" ? loadPaymentTerms(admin, [orderId]) : Promise.resolve(new Map()),
    findInvoiceByOrder(orderId),
    loadCompleteSettings(shop),
    findSale(orderId),
  ]);
  const isTest = isTestOrder(node.tags ?? [], node.customer?.tags);
  const isPro = isProOrder({ customerTags: node.customer?.tags ?? [], purchasingEntityType: node.purchasingEntity?.__typename ?? null });
  // La commande d'un pro livrée sans bon peut encore le recevoir ; un essai, non.
  const tooLate = isTest ? tooLateForNote({ hasInvoice: stored !== null, fulfillments: node.fulfillments }) : stored !== null;
  const payment = paidMeansOf({ displayFinancialStatus: node.displayFinancialStatus, tags: node.tags ?? [], transactions: node.transactions ?? [] }, today);
  const order: SaleNoteOrder = { isTest, isPro, tooLate, payment };
  const saleNote = saleNoteOf(sale, orderId, order, now);
  const privateInvoice = privateInvoiceOf(sale, node, now);
  const detail = toOrderDetail(node, terms.get(orderId) ?? null, today);
  if (detail === null) return { ...base, detail: null, invoice: null, problem: cancelledProblem(sale) };
  const invoice =
    stored === null || stored.shop !== shop
      ? null
      : invoiceShortcuts(stored, settings?.legalName ?? null, channelsByCustomer(await listInvoices(shop)), now);
  const rules = changeRules({
    cancelled: node.cancelledAt !== null,
    financialStatus: node.displayFinancialStatus,
    fulfillmentStatus: node.displayFulfillmentStatus,
    hasInvoice: stored !== null,
  });
  return { ...base, detail, invoice, saleNote, privateInvoice, problem: null, change: await changeData(admin, rules) };
}

/** Commande annulée : rien à livrer, mais une pièce est peut-être restée dans AbaNinja. */
function cancelledProblem(sale: Result<AbaNinjaSale | null, Error>): string {
  const left = sale.ok ? leftAfterCancel(sale.value) : null;
  const problem = "Cette commande a été annulée : rien à livrer.";
  return left === null ? problem : frenchTypography(`${problem} ${left}`);
}

function isDirectInvoice(sale: AbaNinjaSale | null): boolean {
  return sale?.noteState === DIRECT_INVOICE_NOTE_STATE;
}

/** L'état du bon AbaNinja ; une base injoignable n'empêche pas d'afficher la commande. */
function saleNoteOf(sale: Result<AbaNinjaSale | null, Error>, orderId: string, order: SaleNoteOrder, now: Date): SaleNoteView | null {
  if (sale.ok) return isDirectInvoice(sale.value) ? null : saleNoteView(sale.value, order, now);
  logError("État du bon de livraison illisible", sale.error, { orderId });
  return null;
}

/** La facture payée d'un particulier dans AbaNinja (base illisible : rien, le bon l'a déjà journalisé). */
function privateInvoiceOf(sale: Result<AbaNinjaSale | null, Error>, node: OrderDetailNode, now: Date): PrivateInvoiceView | null {
  if (!sale.ok) return null;
  const row = sale.value;
  if (row !== null && !isDirectInvoice(row)) return null;
  const facts = {
    orderTags: node.tags ?? [],
    customerTags: node.customer?.tags ?? [],
    purchasingEntityType: node.purchasingEntity?.__typename ?? null,
    financialStatus: node.displayFinancialStatus,
  };
  return privateInvoiceView(row, privateInvoiceSkip(facts) === null, now);
}

/** Pour modifier les vins : l'autorisation « modifier les commandes » et la liste des vins en vente. */
async function changeData(admin: AdminApiContext, rules: ChangeRules): Promise<OrderChangeData> {
  if (!rules.canEdit) return { rules, products: [], truncated: false };
  const [catalog, scopes] = await Promise.all([loadCatalog(admin), grantedScopes(admin)]);
  if (scopes !== null && !scopes.has(ORDER_EDIT_SCOPE)) {
    const editBlocked = "Changer les vins n’est pas encore activé. Appelez la personne qui s’occupe de l’application. Annuler la commande, en revanche, marche déjà.";
    return { rules: { ...rules, canEdit: false, editBlocked }, products: [], truncated: false };
  }
  if (!catalog.ok) {
    logError("Vins illisibles pour la modification", catalog.error);
    const editBlocked = "La liste des vins ne s’affiche pas pour le moment. Rechargez la page dans un instant.";
    return { rules: { ...rules, canEdit: false, editBlocked }, products: [], truncated: false };
  }
  return { rules, products: catalog.value.products, truncated: catalog.value.truncated };
}

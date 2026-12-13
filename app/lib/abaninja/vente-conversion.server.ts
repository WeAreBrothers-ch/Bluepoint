import { logError, logInfo } from "../core/logger.server";
import { failure, type Result } from "../core/result";
import type { CallOptions } from "./call-options";
import type { AbaNinjaConfig } from "./config.server";
import { convertDeliveryNoteToInvoice, getDeliveryNote, listDeliveryNoteActionNames, markDeliveryNoteSent, updateDeliveryNote } from "./delivery-notes.server";
import type { AbaNinjaError } from "./errors";
import { classifyCreateFailure } from "./invoice-errors";
import { RECEIVER_CHANGED, sameCompany } from "./pro-destinataire";
import { finishProInvoice } from "./pro-facture.server";
import { finishSaleInvoice, receiverOf, remember, type SaleConversionRequest, type SaleOutcome, type SaleReceiver } from "./vente-conversion-finish.server";
import { saleCheckHint, SaleInvoiceError, unsavedChange } from "./vente-errors";
import { claimConversion, markInvoice, markNote } from "./vente-repository.server";

export type { SaleConversionRequest, SalePayment } from "./vente-conversion-finish.server";

/**
 * « J'ai livré » sur une commande dont le bon est fait : le bon est remis aux vins actuels, puis AbaNinja le
 * transforme en facture (le bon devient « converti », c'est-à-dire réglé). La transformation est réservée
 * avant (une seule facture, même si le bouton et le webhook arrivent ensemble) et n'est jamais rejouée.
 */

const DATABASE_DOWN = "La base de l’application ne répond pas. Réessayez dans un instant.";

/** La facture d'un pro sort du brouillon et compte en comptabilité ; celle d'un essai reste un brouillon effaçable. */
function finish(config: AbaNinjaConfig, request: SaleConversionRequest, invoiceUuid: string, options: CallOptions): Promise<SaleOutcome> {
  return request.sale.isTest ? finishSaleInvoice(config, request, invoiceUuid, options) : finishProInvoice(config, request, invoiceUuid, options);
}

function refused(message: string, details: readonly string[] = []): SaleOutcome {
  return failure(new SaleInvoiceError("refusee", message, details));
}

/** Rien n'a été créé : la réservation est rendue pour qu'un nouvel essai puisse la reprendre. */
async function release(orderId: string, error: AbaNinjaError, message: string): Promise<SaleOutcome> {
  await remember(markInvoice(orderId, { state: "refusee", errorCode: error.code }), "réservation non rendue", orderId);
  return refused(message, [error.message]);
}

/** Si AbaNinja ne transforme pas un brouillon, le bon est d'abord marqué envoyé (rien n'est envoyé à personne). */
async function prepareNote(config: AbaNinjaConfig, noteUuid: string, options: CallOptions): Promise<Result<void, AbaNinjaError> | null> {
  const actions = await listDeliveryNoteActionNames(config, noteUuid, options);
  if (!actions.ok || actions.value.includes("convertDNI") || !actions.value.includes("markSent")) return null;
  logInfo("Bon AbaNinja marqué envoyé avant sa facture", { noteUuid });
  return markDeliveryNoteSent(config, noteUuid, options);
}

/** Le bon d'un pro relu avant sa facture : un client corrigé à la main dans AbaNinja n'est jamais remis à l'ancien. */
async function receiverProblem(config: AbaNinjaConfig, noteUuid: string, receiver: SaleReceiver, options: CallOptions): Promise<SaleOutcome | null> {
  const note = await getDeliveryNote(config, noteUuid, options);
  if (!note.ok) return refused("AbaNinja n’a pas donné le bon de livraison : la facture n’est pas faite.", [note.error.message]);
  return sameCompany(note.value.companyUuid, receiver) ? null : refused("Le client du bon de livraison a été changé dans AbaNinja : la facture n’est pas faite.", [RECEIVER_CHANGED]);
}

async function conversionFailed(request: SaleConversionRequest, error: AbaNinjaError): Promise<SaleOutcome> {
  const { orderId, reference } = request.sale;
  if (classifyCreateFailure(error) === "refusee") return release(orderId, error, "AbaNinja a refusé de transformer le bon de livraison en facture.");
  await remember(markInvoice(orderId, { state: "incertaine", errorCode: error.code }), "état incertain non noté", orderId);
  return failure(
    new SaleInvoiceError("incertaine", "AbaNinja n’a pas confirmé la facture du bon de livraison.", [
      `Regardez dans AbaNinja si le bon de référence ${reference} a déjà sa facture.`,
      saleCheckHint(request.sale.isTest),
    ]),
  );
}

export async function convertSaleNote(config: AbaNinjaConfig, request: SaleConversionRequest, options: CallOptions = {}): Promise<SaleOutcome> {
  const { orderId, noteUuid, reference } = request.sale;
  const receiver = receiverOf(request.sale);
  if (noteUuid === null || receiver === null) return refused("Le bon de livraison n’est pas complet dans l’app : la facture n’est pas faite.", [saleCheckHint(request.sale.isTest)]);
  const moved = request.sale.isTest ? null : await receiverProblem(config, noteUuid, receiver, options);
  if (moved !== null) return moved;
  const claimed = await claimConversion(orderId);
  if (!claimed.ok) return refused(DATABASE_DOWN);
  if (!claimed.value) return refused("La facture de ce bon est déjà faite ou en train de l’être.", ["Attendez une minute, puis rechargez la page."]);
  const updated = await updateDeliveryNote(config, noteUuid, { ...request.note, receiver }, options);
  if (!updated.ok) return release(orderId, updated.error, "AbaNinja n’a pas remis le bon de livraison aux vins actuels : la facture n’est pas faite.");
  const prepared = await prepareNote(config, noteUuid, options);
  if (prepared !== null && !prepared.ok) return release(orderId, prepared.error, "AbaNinja n’a pas préparé le bon de livraison pour sa facture.");
  const converted = await convertDeliveryNoteToInvoice(config, noteUuid, options);
  if (!converted.ok) return conversionFailed(request, converted.error);
  const invoiceUuid = converted.value;
  logInfo("Bon AbaNinja transformé en facture", { orderId, reference, invoiceUuid });
  const noted = await remember(markInvoice(orderId, { state: "creee", invoiceUuid, invoiceNumber: null }), "facture non notée", orderId);
  const unsaved = unsavedChange(await markNote(orderId, { state: "converti" }));
  if (unsaved !== null) logError("Facture du bon AbaNinja : bon réglé non noté", unsaved, { orderId });
  if (!noted) {
    return failure(new SaleInvoiceError("incertaine", "La facture est faite dans AbaNinja, mais l’app n’a pas pu le noter.", [`Référence du bon : ${reference}.`, saleCheckHint(request.sale.isTest)]));
  }
  return finish(config, request, invoiceUuid, options);
}

/** Facture déjà née du bon (une étape avait échoué) : la compléter et la rapporter, jamais en refaire une. */
export function resumeSaleInvoice(config: AbaNinjaConfig, request: SaleConversionRequest, options: CallOptions = {}): Promise<SaleOutcome> {
  const { invoiceUuid } = request.sale;
  if (invoiceUuid === null) return Promise.resolve(refused("La facture de ce bon est à vérifier dans AbaNinja.", [saleCheckHint(request.sale.isTest)]));
  return finish(config, request, invoiceUuid, options);
}

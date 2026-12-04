import { logError, logInfo } from "../core/logger.server";
import { failure, success, type Result } from "../core/result";
import type { CallOptions } from "./call-options";
import type { AbaNinjaConfig } from "./config.server";
import type { AbaNinjaInvoiceInput } from "./invoice-input";
import { interpretInvoiceStatus, todayInZurich } from "./invoice-status";
import { createInvoice, getInvoice, markInvoiceSent } from "./invoices.server";
import { PRIVATE_INVOICE_BUTTON } from "./prive-facture-view";
import { settleSalePayment, type SalePayment } from "./vente-conversion-finish.server";
import { SaleInvoiceError } from "./vente-errors";
import { markInvoice, type AbaNinjaSale } from "./vente-repository.server";

/**
 * Facture payée d'un particulier, dans AbaNinja : créée UNE fois (la ligne de la commande est réservée avant),
 * marquée envoyée (elle quitte le brouillon et compte en comptabilité, sans que rien ne parte au client),
 * puis son paiement est inscrit une seule fois. La reprise (finishPrivateInvoice) ne crée jamais de facture.
 */

export interface PrivateInvoiceDone {
  readonly uuid: string;
  /** Numéro donné par AbaNinja (« R02300 ») ; null s'il ne l'a pas encore dit. */
  readonly number: string | null;
}

export type PrivateOutcome = Result<PrivateInvoiceDone, SaleInvoiceError>;

const RETRY_HINT = `Touchez « ${PRIVATE_INVOICE_BUTTON} » sur la fiche de la commande pour reprendre : la facture déjà faite sera reprise, jamais refaite.`;

async function noted(task: Promise<Result<unknown, Error>>, what: string, orderId: string): Promise<void> {
  const result = await task;
  if (!result.ok) logError(`Facture AbaNinja d’un particulier : ${what}`, result.error, { orderId });
}

/** Facture faite, mais AbaNinja ne l'a pas fait passer du brouillon à « envoyée » : le paiement attend. */
function stillDraft(label: string, message: string): Result<never, SaleInvoiceError> {
  return failure(new SaleInvoiceError("refusee", `La facture ${label} est faite dans AbaNinja, mais elle est restée en brouillon.`, [message, RETRY_HINT]));
}

/** La sort du brouillon, puis inscrit le paiement s'il manque. Rejouable, ne crée jamais de facture. */
export async function finishPrivateInvoice(
  config: AbaNinjaConfig,
  sale: AbaNinjaSale & { readonly invoiceUuid: string },
  payment: SalePayment,
  options: CallOptions = {},
): Promise<PrivateOutcome> {
  const { orderId, invoiceUuid } = sale;
  const sent = await markInvoiceSent(config, invoiceUuid, options);
  const read = await getInvoice(config, invoiceUuid, options);
  const number = (read.ok ? read.value.systemInvoiceNumber : null) ?? sale.invoiceNumber;
  if (number !== sale.invoiceNumber) await noted(markInvoice(orderId, { state: "creee", invoiceUuid, invoiceNumber: number }), "numéro non noté", orderId);
  const label = number ?? sale.reference;
  const status = read.ok ? interpretInvoiceStatus(read.value, todayInZurich(new Date())) : "inconnu";
  if (!sent.ok && (status === "brouillon" || status === "inconnu")) {
    logError("Facture AbaNinja d’un particulier restée en brouillon", sent.error, { orderId, reference: sale.reference });
    return stillDraft(label, sent.error.message);
  }
  const unpaid = await settleSalePayment(config, sale, payment, { uuid: invoiceUuid, label, alreadyPaid: status === "payee", retryHint: `touchez « ${PRIVATE_INVOICE_BUTTON} »` }, options);
  if (unpaid !== null) return unpaid;
  logInfo("Facture AbaNinja d’un particulier faite et payée", { orderId, reference: sale.reference, number });
  return success({ uuid: invoiceUuid, number });
}

function createFailed(sale: AbaNinjaSale, outcome: "refusee" | "incertaine", message: string): Result<never, SaleInvoiceError> {
  if (outcome === "refusee") return failure(new SaleInvoiceError("refusee", "AbaNinja a refusé la facture de cette commande.", [message, RETRY_HINT]));
  return failure(
    new SaleInvoiceError("incertaine", `La facture ${sale.reference} est peut-être faite dans AbaNinja.`, [
      `Cherchez la référence ${sale.reference} dans AbaNinja : si la facture n’y est pas, faites-la à la main.`,
    ]),
  );
}

/** Crée la facture : à n'appeler qu'avec la ligne réservée par claimDirectInvoice (AbaNinja ne protège pas des doublons). */
export async function createPrivateInvoice(
  config: AbaNinjaConfig,
  sale: AbaNinjaSale,
  input: AbaNinjaInvoiceInput,
  payment: SalePayment,
  options: CallOptions = {},
): Promise<PrivateOutcome> {
  const { orderId } = sale;
  const created = await createInvoice(config, input, options);
  if (!created.ok) {
    const { outcome } = created.error;
    await noted(markInvoice(orderId, { state: outcome === "refusee" ? "refusee" : "incertaine", errorCode: created.error.code }), "échec non noté", orderId);
    logError("Facture AbaNinja d’un particulier non faite", created.error, { orderId, reference: sale.reference, outcome });
    return createFailed(sale, outcome, created.error.message);
  }
  const { uuid, systemInvoiceNumber } = created.value;
  const marked = await markInvoice(orderId, { state: "creee", invoiceUuid: uuid, invoiceNumber: systemInvoiceNumber });
  if (!marked.ok) logError("Facture AbaNinja d’un particulier faite, non notée", marked.error, { orderId, invoiceUuid: uuid });
  const row = marked.ok ? marked.value : { ...sale, invoiceState: "creee", invoiceNumber: systemInvoiceNumber };
  return finishPrivateInvoice(config, { ...row, invoiceUuid: uuid }, payment, options);
}

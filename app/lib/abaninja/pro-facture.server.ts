import { logError, logInfo } from "../core/logger.server";
import { failure, success, type Result } from "../core/result";
import { findQrBankAccount } from "./bank-accounts.server";
import type { CallOptions } from "./call-options";
import type { AbaNinjaConfig } from "./config.server";
import type { AbaNinjaInvoiceInput } from "./invoice-input";
import { interpretInvoiceStatus, todayInZurich, type InvoiceReadState } from "./invoice-status";
import { updateInvoice } from "./invoice-update.server";
import { getInvoice, markInvoiceSent, type InvoiceDetails } from "./invoices.server";
import { downloadDraftInvoicePdf, downloadInvoicePdf } from "./pdf-download.server";
import { amountLeft } from "./pro-paiement-regles";
import { RECEIVER_CHANGED, sameCompany } from "./pro-destinataire";
import { incomplete, receiverOf, remember, settleSalePayment, type SaleConversionRequest, type SaleOutcome, type SalePayment } from "./vente-conversion-finish.server";
import { RETRY_HINT, SaleInvoiceError } from "./vente-errors";
import { markInvoice, type AbaNinjaSale } from "./vente-repository.server";

/**
 * Fin de la facture d'un pro, née de son bon : complétée (client, compte QR, dates, conditions), sortie du
 * brouillon (elle compte en comptabilité, rien ne part au client), paiement inscrit si la commande est payée,
 * puis son PDF. Rejouable : rien ici ne crée de facture, et une facture sortie du brouillon n'est plus modifiée.
 */

async function pdfOf(config: AbaNinjaConfig, invoiceUuid: string, input: AbaNinjaInvoiceInput, paid: boolean, label: string, options: CallOptions) {
  const pdf = await downloadInvoicePdf(config, invoiceUuid, options);
  if (pdf.ok) return pdf;
  // L'aperçu porte une QR-facture à payer : jamais pour une commande déjà payée.
  const preview = paid ? pdf : await downloadDraftInvoicePdf(config, invoiceUuid, input, options);
  if (preview.ok) return preview;
  const message = `La facture ${label} est faite dans AbaNinja, mais l’app n’a pas pu récupérer son PDF.`;
  return failure(new SaleInvoiceError("refusee", message, [preview.error.message, RETRY_HINT]));
}

interface DraftToComplete {
  readonly sale: AbaNinjaSale;
  readonly invoiceUuid: string;
  readonly input: AbaNinjaInvoiceInput;
}

function stateOf(read: InvoiceDetails): InvoiceReadState {
  return interpretInvoiceStatus(read, todayInZurich(new Date()));
}

function stillDraft(read: InvoiceDetails): boolean {
  const state = stateOf(read);
  return state === "brouillon" || state === "inconnu";
}

/** La facture complétée et sortie du brouillon, telle qu'AbaNinja la rend ; déjà sortie (nouvel essai) : telle quelle. */
async function issued(config: AbaNinjaConfig, { sale, invoiceUuid, input }: DraftToComplete, options: CallOptions): Promise<Result<InvoiceDetails, SaleInvoiceError>> {
  const before = await getInvoice(config, invoiceUuid, options);
  if (!before.ok) return incomplete(sale.reference, "numéro et état de la facture", before.error);
  if (sale.invoiceNumber !== null || !stillDraft(before.value)) return before;
  if (!sameCompany(before.value.companyUuid, input.receiver)) return failure(new SaleInvoiceError("refusee", `Le client de la facture ${sale.reference} a été changé dans AbaNinja.`, [RECEIVER_CHANGED]));
  const updated = await updateInvoice(config, invoiceUuid, input, options);
  if (!updated.ok) return incomplete(sale.reference, "client, dates, conditions et compte de la QR-facture", updated.error);
  const sent = await markInvoiceSent(config, invoiceUuid, options);
  const after = await getInvoice(config, invoiceUuid, options);
  if (!after.ok) return incomplete(sale.reference, "numéro et état de la facture", after.error);
  if (sent.ok || !stillDraft(after.value)) return after;
  logError("Facture d’un pro restée en brouillon dans AbaNinja", sent.error, { orderId: sale.orderId, reference: sale.reference });
  return incomplete(sale.reference, "elle est restée en brouillon", sent.error);
}

/** Le paiement, ramené à ce qui reste dû si un acompte est déjà noté dans AbaNinja. */
function remainingPayment(payment: SalePayment | null, read: InvoiceDetails, label: string): Result<SalePayment | null, SaleInvoiceError> {
  if (payment === null) return success(null);
  const amountChf = amountLeft({ state: stateOf(read), openAmount: read.openAmount }, payment.amountChf);
  if (amountChf !== null) return success({ ...payment, amountChf });
  return failure(new SaleInvoiceError("refusee", `La facture ${label} est déjà payée en partie dans AbaNinja, et l’app ne sait pas combien il reste.`, ["Inscrivez le reste à la main dans AbaNinja.", RETRY_HINT]));
}

export async function finishProInvoice(config: AbaNinjaConfig, request: SaleConversionRequest, invoiceUuid: string, options: CallOptions = {}): Promise<SaleOutcome> {
  const { sale, isPaid } = request;
  const receiver = receiverOf(sale);
  if (receiver === null) return failure(new SaleInvoiceError("refusee", "Le bon de livraison n’est pas complet dans l’app : la facture attend.", [RETRY_HINT]));
  const bank = await findQrBankAccount(config, options);
  if (!bank.ok) return incomplete(sale.reference, "compte bancaire de la QR-facture", bank.error);
  const input: AbaNinjaInvoiceInput = { ...request.invoice, receiver, bankAccountUuid: bank.value.uuid };
  const read = await issued(config, { sale, invoiceUuid, input }, options);
  if (!read.ok) return read;
  const number = read.value.systemInvoiceNumber ?? sale.invoiceNumber;
  const label = number ?? sale.reference;
  // Noté avant le paiement : un nouvel essai ne modifie plus une facture sortie du brouillon.
  await remember(markInvoice(sale.orderId, { state: "creee", invoiceUuid, invoiceNumber: number }), "numéro non noté", sale.orderId);
  const payment = remainingPayment(request.payment, read.value, label);
  if (!payment.ok) return payment;
  const unpaid = await settleSalePayment(config, sale, payment.value, { uuid: invoiceUuid, label, alreadyPaid: stateOf(read.value) === "payee" }, options);
  if (unpaid !== null) return unpaid;
  const pdf = await pdfOf(config, invoiceUuid, input, isPaid, label, options);
  if (!pdf.ok) return pdf;
  logInfo("Facture d’un pro prête dans AbaNinja", { orderId: sale.orderId, reference: sale.reference, number });
  return success({ uuid: invoiceUuid, number, reference: sale.reference, pdf: pdf.value });
}

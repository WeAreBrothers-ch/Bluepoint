import { logError, logInfo } from "../core/logger.server";
import { failure, success, type Result } from "../core/result";
import { findInvoiceByOrder } from "../factures/repository.server";
import type { OrderGid } from "../shopify/ids";
import type { AbaNinjaLink } from "../clients-abaninja/link";
import { readAbaNinjaConfig, type AbaNinjaConfig } from "./config.server";
import { createDeliveryNote, getDeliveryNote } from "./delivery-notes.server";
import { classifyCreateFailure } from "./invoice-errors";
import { linkedReceiver } from "./prive-client.server";
import { planProNote, proLinkOf, staysInApp, type ProNotePlan } from "./pro-plan";
import type { SaleReceiver } from "./vente-conversion-finish.server";
import { saleInputOf, type SaleOrder } from "./vente-bon-source.server";
import type { SaleNoteOutcome } from "./vente-bon-types";
import { noteCheckHint, unsavedChange } from "./vente-errors";
import { claimSale, markNote, type NoteUpdate } from "./vente-repository.server";

/**
 * Bon de livraison AbaNinja de la vraie commande d'un pro, au nom de sa fiche AbaNinja. L'app ne crée, ne
 * modifie et ne supprime JAMAIS une fiche client ici : sans fiche reliée, le bon attend et l'app dit quoi faire.
 * La ligne de vente est prise avant la création (une commande = un bon) ; un bon en doute n'est jamais redemandé.
 */

const LINK_HELP = "Reliez ce client à sa fiche sur la page « Clients AbaNinja » (créez-la d’abord dans AbaNinja s’il n’en a pas), puis touchez « Créer le bon de livraison ».";
const CHECK_HINT = "Regardez dans AbaNinja, menu « Bulletins de livraison ».";

function refused(message: string): SaleNoteOutcome {
  return { kind: "refuse", message };
}

async function remember(orderId: OrderGid, update: NoteUpdate): Promise<void> {
  const problem = unsavedChange(await markNote(orderId, update));
  if (problem !== null) logError("Bon de livraison d’un pro : état non enregistré", problem, { orderId, state: update.state });
}

/** L'entreprise AbaNinja du pro, relue dans AbaNinja (lecture seule). */
async function proReceiver(config: AbaNinjaConfig, link: AbaNinjaLink | null): Promise<Result<SaleReceiver, Error>> {
  if (link === null) return failure(new Error(`Ce client n’est pas encore relié à AbaNinja. ${LINK_HELP}`));
  const found = await linkedReceiver(config, link);
  if (!found.ok) return failure(new Error(`AbaNinja n’a pas donné la fiche du client. ${found.error.message}`));
  if (found.value === null) return failure(new Error(`La fiche AbaNinja de ce client n’existe plus. ${LINK_HELP}`));
  const { receiver } = found.value;
  if (!("companyUuid" in receiver)) return failure(new Error(`La fiche AbaNinja de ce client n’est pas celle d’une entreprise. ${LINK_HELP}`));
  return success({ addressUuid: receiver.addressUuid, companyUuid: receiver.companyUuid });
}

async function uncertain(orderId: OrderGid, errorCode: string, reference: string, receiver: SaleReceiver): Promise<SaleNoteOutcome> {
  await remember(orderId, { state: "incertain", errorCode, ...receiver });
  return { kind: "incertain", message: `AbaNinja n’a pas confirmé le bon de livraison (référence ${reference}). ${CHECK_HINT} ${noteCheckHint(false)}` };
}

/** Le bon, en brouillon : rien n'est envoyé au client. */
async function makeNote(config: AbaNinjaConfig, orderId: OrderGid, plan: ProNotePlan, receiver: SaleReceiver): Promise<SaleNoteOutcome> {
  const created = await createDeliveryNote(config, { ...plan.note, receiver });
  if (!created.ok) {
    if (classifyCreateFailure(created.error) !== "refusee") return uncertain(orderId, created.error.code, plan.reference, receiver);
    await remember(orderId, { state: "refuse", errorCode: created.error.code });
    return refused(`AbaNinja a refusé le bon de livraison : ${created.error.message}`);
  }
  if (created.value.kind === "incertain") return uncertain(orderId, "bon_en_attente", plan.reference, receiver);
  const noteUuid = created.value.uuid;
  logInfo("Bon de livraison d’un pro créé dans AbaNinja", { orderId, noteUuid });
  const read = await getDeliveryNote(config, noteUuid);
  const noteNumber = read.ok ? read.value.number : null;
  await remember(orderId, { state: "cree", noteUuid, noteNumber, ...receiver });
  return { kind: "cree", noteNumber };
}

export async function createProNote(shop: string, orderId: OrderGid, order: SaleOrder, now: Date): Promise<SaleNoteOutcome> {
  if ((await findInvoiceByOrder(orderId)) !== null) return refused("La facture de cette commande est déjà faite par l’app : pas de bon dans AbaNinja.");
  const input = await saleInputOf(shop, order, now);
  if (!input.ok) return refused(input.error.message);
  const reason = staysInApp(input.value, order.source.contact);
  if (reason !== null) return refused(`${reason} L’app fera elle-même la facture de cette commande, à reporter dans AbaNinja.`);
  const plan = planProNote(input.value, order.plannedDate, now);
  if (!plan.ok) return refused(`${plan.error.message} Le bon de livraison n’est pas fait.`);
  const config = readAbaNinjaConfig();
  if (!config.ok) return refused(config.error.message);
  const receiver = await proReceiver(config.value, proLinkOf(order.source.contact));
  if (!receiver.ok) return refused(receiver.error.message);
  const claim = await claimSale({ shop, orderId, orderName: plan.value.orderName, reference: plan.value.reference, isTest: false });
  if (!claim.ok) throw claim.error;
  return claim.value.claimed ? makeNote(config.value, orderId, plan.value, receiver.value) : { kind: "deja_fait" };
}

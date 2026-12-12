import type { InvoiceInput } from "@bluepoint/facture-qr";
import { parseLink, type AbaNinjaLink } from "../clients-abaninja/link";
import { success, type Result } from "../core/result";
import { isProOrder } from "../factures/pro-order";
import type { InvoiceContactOrder } from "../factures/order-query";
import { todayInZurich } from "./invoice-status";
import { privateReference } from "./prive-plan";
import { plannedDeliveryDate, saleNoteBody, type SaleNoteBody } from "./vente-bon-plan";
import { orderNameOf, salePositions } from "./vente-positions";

/**
 * Vraies commandes des pros dans AbaNinja : bon de livraison à l'arrivée, facture née du bon à la livraison.
 * Une commande qu'AbaNinja ne sait pas recevoir telle quelle (rabais, plusieurs TVA, client relié à une fiche de
 * personne) garde la facture de l'app.
 * Fonctions pures.
 */

type ProContact = Pick<InvoiceContactOrder, "customer" | "purchasingEntity">;

export function isProContact(contact: ProContact): boolean {
  return isProOrder({ customerTags: contact.customer?.tags ?? [], purchasingEntityType: contact.purchasingEntity?.__typename ?? null });
}

/** La fiche AbaNinja de son entreprise, à défaut celle du client lui-même. */
export function proLinkOf(contact: ProContact): AbaNinjaLink | null {
  return parseLink(contact.purchasingEntity?.company?.abaninja?.value) ?? parseLink(contact.customer?.abaninja?.value);
}

/** Pourquoi AbaNinja ne peut pas recevoir cette commande telle quelle ; null : il peut (au besoin une fois le client relié). */
export function staysInApp(input: InvoiceInput, contact: ProContact): string | null {
  if (proLinkOf(contact)?.kind === "person") return "Ce pro est relié à une fiche de personne dans AbaNinja, et un bon de livraison demande une entreprise.";
  const positions = salePositions(input);
  return positions.ok ? null : positions.error.message;
}

export interface ProNotePlan {
  readonly reference: string;
  readonly orderName: string;
  readonly note: SaleNoteBody;
}

/** Le bon d'une commande, sous la référence « BP-CMD-1042 » (une par commande). */
export function planProNote(input: InvoiceInput, plannedDate: string | null, now: Date): Result<ProNotePlan, Error> {
  const today = todayInZurich(now);
  const orderName = orderNameOf(input);
  const reference = privateReference(orderName);
  const note = saleNoteBody(input, { reference, orderName, isTest: false, noteDate: today, deliveryDate: plannedDeliveryDate(plannedDate, today) });
  return note.ok ? success({ reference, orderName, note: note.value }) : note;
}

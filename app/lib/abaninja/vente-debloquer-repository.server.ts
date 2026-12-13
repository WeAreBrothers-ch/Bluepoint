import prisma from "../../db.server";
import type { Result } from "../core/result";
import { DIRECT_INVOICE_NOTE_STATE } from "./vente-doute";
import { guarded } from "./vente-repository.server";

/** « Débloquer » une vraie commande : seules des pièces en doute, jamais une facture faite ni un essai. */

const UNSURE_INVOICE = { in: ["en_cours", "incertaine"] };

/**
 * « Débloquer » une vraie commande : la facture en doute n'existe pas dans AbaNinja, sa réservation est rendue.
 * `seenAt` (la ligne telle qu'elle a été lue) : si elle a bougé depuis, rien n'est changé.
 */
export function releaseUnsureInvoice(orderId: string, seenAt: Date): Promise<Result<boolean, Error>> {
  return guarded(async () => {
    const { count } = await prisma.abaNinjaSale.updateMany({
      where: { orderId, isTest: false, invoiceState: UNSURE_INVOICE, updatedAt: seenAt },
      data: { invoiceState: null },
    });
    return count === 1;
  });
}

/** « Débloquer » une vraie commande dont le bon n'est pas (ou plus) dans AbaNinja : la ligne disparaît, tout peut se refaire. */
export function releaseUnsureSale(orderId: string, seenAt: Date): Promise<Result<boolean, Error>> {
  return guarded(async () => {
    const { count } = await prisma.abaNinjaSale.deleteMany({
      where: {
        orderId,
        isTest: false,
        updatedAt: seenAt,
        OR: [{ invoiceState: null, noteState: { in: ["en_cours", "incertain"] } }, { invoiceState: UNSURE_INVOICE, noteState: { not: DIRECT_INVOICE_NOTE_STATE } }],
      },
    });
    return count === 1;
  });
}

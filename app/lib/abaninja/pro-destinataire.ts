/** Client d'un bon ou d'une facture de pro : celui que l'app a mis, ou un autre choisi à la main dans AbaNinja ? */

/** Faux seulement si AbaNinja nomme une AUTRE entreprise ; vrai s'il ne dit rien. */
export function sameCompany(inAbaNinja: string | null, expected: { readonly companyUuid: string } | { readonly addressUuid: string }): boolean {
  if (inAbaNinja === null || !("companyUuid" in expected)) return true;
  return inAbaNinja.toLowerCase() === expected.companyUuid.toLowerCase();
}

export const RECEIVER_CHANGED =
  "L’app ne remet pas l’ancien client : terminez cette commande dans AbaNinja. Le lien de ce client dans l’app est faux : appelez la personne qui s’occupe de l’application avant sa prochaine commande.";

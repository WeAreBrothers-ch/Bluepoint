/** Ce que donne la demande d'un bon de livraison AbaNinja, d'essai ou d'un pro. */
export type SaleNoteOutcome =
  | { readonly kind: "pas_concernee" }
  | { readonly kind: "deja_fait" }
  | { readonly kind: "cree"; readonly noteNumber: string | null }
  | { readonly kind: "refuse" | "incertain"; readonly message: string };

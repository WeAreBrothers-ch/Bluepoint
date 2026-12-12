import { createHash } from "node:crypto";

/**
 * Identifiant externe de l'entreprise créée pour une demande pro : toujours le même pour la même demande.
 * En forme d'UUID, la seule que la recherche d'entreprises de Shopify accepte pour ce champ.
 */
export function companyExternalId(requestId: string): string {
  const hex = createHash("sha256").update(`bluepoint-demande-pro:${requestId}`).digest("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), `5${hex.slice(13, 16)}`, `8${hex.slice(17, 20)}`, hex.slice(20, 32)].join("-");
}

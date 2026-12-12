import { formatChf } from "../format/money";
import { NBSP, NNBSP } from "../format/typography";
import { CARTON_SIZE, type ProductOption } from "./types";

/** Pour qui sont les prix affichés dans la liste des vins : le client choisi, ou personne encore. */
export type PriceAudience = "pro" | "particulier" | null;

type WinePrices = Pick<ProductOption, "priceCents" | "proPriceCents">;

/**
 * Prix d'un vin dans la liste « Vins » : seulement celui qui compte pour le client au téléphone
 * (pro ou particulier), à la bouteille et au carton. Sans client choisi, les deux prix de la bouteille.
 * Les deux prix viennent de Shopify : le prix de la bouteille (particuliers) et la liste « Prix pros ».
 * Un vin sans prix pro se vend aux pros au prix particulier.
 */
export function winePriceText(wine: WinePrices, audience: PriceAudience): string {
  const { priceCents, proPriceCents } = wine;
  if (audience === null) {
    const pro = proPriceCents === null ? "pas de prix pro" : `${formatChf(proPriceCents)} pro`;
    return `Bouteille${NNBSP}: ${pro}, ${formatChf(priceCents)} particulier`;
  }
  const unit = audience === "pro" ? (proPriceCents ?? priceCents) : priceCents;
  const note = audience !== "pro" ? "" : proPriceCents === null ? ` (pas de prix${NBSP}pro)` : ` (prix${NBSP}pro)`;
  return `${formatChf(unit)} la bouteille · ${formatChf(unit * CARTON_SIZE)} le carton${note}`;
}

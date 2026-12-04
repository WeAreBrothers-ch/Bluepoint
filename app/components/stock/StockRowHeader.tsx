import { formatChf } from "../../lib/format/money";
import { priceLine } from "../../lib/prix/pro";
import type { StockItem } from "../../lib/stock/stock";

/** En-tête d'un vin de la page Stock : sa photo s'il en a une, son nom et ses deux prix. */

interface StockRowHeaderProps {
  readonly item: StockItem;
  readonly imageUrl: string | null;
  /** Prix pros illisibles : seul le prix particulier est montré (le prix pro affiché serait faux). */
  readonly proPricesKnown: boolean;
}

export function StockRowHeader({ item, imageUrl, proPricesKnown }: StockRowHeaderProps) {
  return (
    <s-grid gridTemplateColumns={imageUrl === null ? "minmax(0, 1fr)" : "auto minmax(0, 1fr)"} gap="small-200" alignItems="center">
      {/* Pas de case grise vide quand le vin n'a pas encore de photo : le nom prend toute la place. */}
      {imageUrl === null ? null : <s-thumbnail src={imageUrl} alt={item.imageAlt} size="small" />}
      <s-stack direction="block" gap="small-500">
        <s-heading>{item.label}</s-heading>
        {item.priceCents === null ? null : (
          <s-text color="subdued">{proPricesKnown ? priceLine(item.priceCents, item.proPriceCents) : `Particuliers ${formatChf(item.priceCents)}`}</s-text>
        )}
      </s-stack>
    </s-grid>
  );
}

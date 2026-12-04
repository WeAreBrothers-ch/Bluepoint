import { formatInteger } from "../../lib/format/money";
import { bottles, reservedText, splitCartons, type StockItem } from "../../lib/stock/stock";

/** Ce qui reste d'un vin : le gros nombre de cartons à vendre, l'alerte « bientôt épuisé », et ce qui est réservé. */

function LevelBadge({ item }: { readonly item: StockItem }) {
  if (item.level === "epuise") return <s-badge tone="critical">Plus de bouteilles</s-badge>;
  if (item.level === "bas") return <s-badge tone="warning">Bientôt épuisé</s-badge>;
  return null;
}

export function StockCount({ item }: { readonly item: StockItem }) {
  const reserved = reservedText(item);
  const place = item.place;
  if (place === null) return <s-text color="subdued">Les bouteilles de ce vin ne sont pas comptées.</s-text>;
  return (
    <s-stack direction="block" gap="small-200">
      {/* Le gros chiffre à gauche, l'explication à côté (elle passe à la ligne sous elle-même, pas sous le chiffre). */}
      <s-grid gridTemplateColumns="auto minmax(0, 1fr)" gap="small-200" alignItems="center">
        <s-text type="strong" {...(item.level === "epuise" ? { tone: "critical" as const } : {})}>
          <span style={{ fontSize: "32px", lineHeight: 1.1 }}>{formatInteger(splitCartons(item.available).cartons)}</span>
        </s-text>
        <s-text color="subdued">
          {`${splitCartons(item.available).cartons > 1 ? "cartons" : "carton"} à vendre${
            splitCartons(item.available).loose > 0 ? ` + ${bottles(splitCartons(item.available).loose)}` : ""
          } (${bottles(Math.max(item.available, 0))})`}
        </s-text>
      </s-grid>
      {item.level === "epuise" || item.level === "bas" ? (
        <s-stack direction="inline">
          <LevelBadge item={item} />
        </s-stack>
      ) : null}
      {reserved === null ? null : <s-text color="subdued">{reserved}</s-text>}
    </s-stack>
  );
}

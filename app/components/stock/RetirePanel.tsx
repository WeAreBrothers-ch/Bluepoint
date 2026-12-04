import type { StockItem } from "../../lib/stock/stock";
import { retireWarnings } from "../../lib/stock/retire";
import { ChoiceButtons } from "../ChoiceButtons";
import { FILL } from "../fill";

/** « Retirer ce vin de la vente ? » : ce qui va se passer, ce qui reste en cave, et comment revenir en arrière. */
export function RetirePanel({ item, busy, onConfirm, onCancel }: { readonly item: StockItem; readonly busy: boolean; readonly onConfirm: () => void; readonly onCancel: () => void }) {
  return (
    <s-box padding="base" background="subdued" borderRadius="base">
      <s-stack direction="block" gap="small-200">
        <s-text type="strong">{`Retirer « ${item.label} » de la vente\u202F?`}</s-text>
        <s-text>Il disparaît du site, de « Prendre une commande » et de cette liste.</s-text>
        {retireWarnings(item).map((warning) => (
          <s-text key={warning}>{warning}</s-text>
        ))}
        <s-text color="subdued">
          Ses ventes passées restent dans les factures et les litres vendus. Vous pourrez le remettre en vente en bas de cette page.
        </s-text>
        <ChoiceButtons>
          <s-button {...FILL} variant="primary" tone="critical" icon="archive" onClick={onConfirm} {...(busy ? { loading: true } : {})}>
            Oui, retirer de la vente
          </s-button>
          <s-button {...FILL} icon="arrow-left" onClick={onCancel} {...(busy ? { disabled: true } : {})}>
            Non, garder ce vin
          </s-button>
        </ChoiceButtons>
      </s-stack>
    </s-box>
  );
}

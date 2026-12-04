import { useState } from "react";
import { formatChf } from "../../lib/format/money";
import { pricePairProblem, suggestedPublicCents, SUGGESTED_MARKUP_PERCENT } from "../../lib/prix/pro";
import { centsToMoney, parsePrice } from "../../lib/stock/price";
import type { StockItem } from "../../lib/stock/stock";
import { FILL } from "../fill";

/**
 * « Modifier le prix » d'un vin : les deux prix, chacun dans sa case. Aucun n'est calculé d'office ;
 * un bouton propose le prix particulier à +15 % du prix pro, à prendre ou à laisser.
 */

export interface PriceChoice {
  readonly proPrice: string;
  readonly publicPrice: string;
}

interface PricePanelProps {
  readonly item: StockItem;
  readonly busy: boolean;
  readonly onSubmit: (choice: PriceChoice) => void;
  readonly onCancel: () => void;
}

function startValue(cents: number | null): string {
  return cents === null ? "" : centsToMoney(cents);
}

export function PricePanel({ item, busy, onSubmit, onCancel }: PricePanelProps) {
  const [proPrice, setProPrice] = useState(startValue(item.proPriceCents));
  const [publicPrice, setPublicPrice] = useState(startValue(item.priceCents));
  const pro = parsePrice(proPrice);
  const pub = parsePrice(publicPrice);
  const suggestion = pro.ok ? suggestedPublicCents(pro.cents) : null;
  const offerSuggestion = suggestion !== null && (!pub.ok || pub.cents !== suggestion);
  const problem = pro.ok && pub.ok ? pricePairProblem(pro.cents, pub.cents) : null;
  const empty = proPrice.trim() === "" || publicPrice.trim() === "";
  return (
    <s-box padding="base" background="subdued" borderRadius="base">
      <s-stack direction="block" gap="small-200">
        <s-text-field
          label="Prix pro d’une bouteille (CHF)"
          details={item.proPriceCents === null ? "Ce vin n’a pas encore de prix pro. Ex. 45 ou 45.50." : "Ce que paient les restaurants et entreprises."}
          value={proPrice}
          onInput={(event) => setProPrice(event.currentTarget.value)}
        />
        <s-text-field
          label="Prix particulier d’une bouteille (CHF)"
          details="Le prix du site pour tout le monde."
          value={publicPrice}
          onInput={(event) => setPublicPrice(event.currentTarget.value)}
        />
        {offerSuggestion && suggestion !== null ? (
          <s-button {...FILL} variant="tertiary" icon="wand" onClick={() => setPublicPrice(centsToMoney(suggestion))} {...(busy ? { disabled: true } : {})}>
            {`Prix particulier = prix pro + ${SUGGESTED_MARKUP_PERCENT}\u00A0% (${formatChf(suggestion)})`}
          </s-button>
        ) : null}
        {problem === null ? null : <s-banner tone="warning" heading={problem} />}
        <s-grid gridTemplateColumns="minmax(0, 1fr)" gap="small-200">
          <s-button
            {...FILL}
            variant="primary"
            icon="check"
            onClick={() => onSubmit({ proPrice, publicPrice })}
            {...(busy ? { loading: true } : {})}
            {...(empty || problem !== null ? { disabled: true } : {})}
          >
            Enregistrer les deux prix
          </s-button>
          <s-button {...FILL} icon="x" onClick={onCancel} {...(busy ? { disabled: true } : {})}>
            Annuler
          </s-button>
        </s-grid>
      </s-stack>
    </s-box>
  );
}

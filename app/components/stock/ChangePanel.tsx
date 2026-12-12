import { useState } from "react";
import { CARTON_SIZE } from "../../lib/commande/types";
import {
  bottles,
  cartonsText,
  confirmationQuestion,
  MAX_CARTONS,
  PALLET_CARTONS,
  parseCount,
  splitCartons,
  type StockIntent,
  type StockItem,
} from "../../lib/stock/stock";
import { CHOICE_GRID, ChoiceButtons } from "../ChoiceButtons";
import { FILL } from "../fill";

/** « Ajouter » des cartons (vin reçu) ou « Corriger » le nombre (après un comptage de la cave), avec confirmation des chiffres étonnants. */

interface ChangePanelProps {
  readonly item: StockItem;
  readonly intent: StockIntent;
  readonly busy: boolean;
  readonly onSubmit: (quantity: number) => void;
  readonly onCancel: () => void;
}

/** Boutons qui ajoutent des cartons : on appuie deux fois sur « + 1 palette » pour deux palettes. */
const CARTON_STEPS: readonly { readonly cartons: number; readonly label: string }[] = [
  { cartons: 1, label: "+ 1 carton" },
  { cartons: 5, label: "+ 5 cartons" },
  { cartons: 10, label: "+ 10 cartons" },
  // « (100 cartons) » est écrit sous les boutons : sur un téléphone, il ne tiendrait pas dans le bouton.
  { cartons: PALLET_CARTONS, label: "+ 1 palette" },
];

export function ChangePanel({ item, intent, busy, onSubmit, onCancel }: ChangePanelProps) {
  const adding = intent === "ajouter";
  const start = splitCartons(item.onHand);
  // Ajout : on compte en cartons. Comptage : cartons pleins, plus les bouteilles des cartons entamés.
  const [fullCartons, setFullCartons] = useState(adding ? 0 : start.cartons);
  const [loose, setLoose] = useState(adding ? 0 : start.loose);
  const quantity = fullCartons * CARTON_SIZE + (adding ? 0 : loose);
  // Une faute de frappe (0, ou 100 cartons au lieu de 10) part dans Shopify : on redemande avant.
  const [asking, setAsking] = useState<string | null>(null);
  const ready = adding ? quantity > 0 : true;
  const submit = () => {
    const question = confirmationQuestion(intent, item.onHand, quantity);
    if (question === null || asking !== null) onSubmit(quantity);
    else setAsking(question);
  };
  if (asking !== null) {
    return (
      <s-box padding="base" background="subdued" borderRadius="base">
        <s-stack direction="block" gap="small-200">
          <s-text type="strong">{asking}</s-text>
          <ChoiceButtons>
            <s-button {...FILL} variant="primary" icon="check" onClick={submit} {...(busy ? { loading: true } : {})}>
              Oui, enregistrer
            </s-button>
            <s-button {...FILL} icon="arrow-left" onClick={() => setAsking(null)} {...(busy ? { disabled: true } : {})}>
              Non, corriger
            </s-button>
          </ChoiceButtons>
        </s-stack>
      </s-box>
    );
  }
  return (
    <s-box padding="base" background="subdued" borderRadius="base">
      <s-stack direction="block" gap="base">
        {adding ? (
          <>
            <s-box maxInlineSize="320px">
              <s-number-field
                label="Cartons reçus"
                value={String(fullCartons)}
                min={0}
                step={1}
                inputMode="numeric"
                details={`${CARTON_SIZE} bouteilles par carton`}
                onInput={(event) => setFullCartons(parseCount(event.currentTarget.value, MAX_CARTONS))}
              />
            </s-box>
            {/* Deux par ligne : de gros boutons faciles à toucher, même sur un téléphone. */}
            <s-grid gridTemplateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap="small-200">
              {CARTON_STEPS.map((step) => (
                <s-button {...FILL} key={step.cartons} onClick={() => setFullCartons((value) => Math.min(value + step.cartons, MAX_CARTONS))}>
                  {step.label}
                </s-button>
              ))}
            </s-grid>
            <s-text color="subdued">{`1 palette = ${PALLET_CARTONS} cartons`}</s-text>
            {fullCartons === 0 ? null : (
              <s-stack direction="inline">
                <s-button variant="tertiary" icon="reset" onClick={() => setFullCartons(0)}>
                  Remettre à zéro
                </s-button>
              </s-stack>
            )}
          </>
        ) : (
          <>
            {/* L'un sous l'autre sur un téléphone : côte à côte, les intitulés étaient coupés (« Ca… », « Bo… »). */}
            <s-query-container>
              <s-grid gridTemplateColumns={CHOICE_GRID} gap="base" alignItems="end">
                <s-box>
                  <s-number-field
                    label="Cartons pleins"
                    value={String(fullCartons)}
                    min={0}
                    step={1}
                    inputMode="numeric"
                    onInput={(event) => setFullCartons(parseCount(event.currentTarget.value, MAX_CARTONS))}
                  />
                </s-box>
                <s-box>
                  <s-number-field
                    label="Bouteilles en plus"
                    value={String(loose)}
                    min={0}
                    max={CARTON_SIZE - 1}
                    step={1}
                    inputMode="numeric"
                    details="Cartons entamés"
                    onInput={(event) => setLoose(parseCount(event.currentTarget.value, CARTON_SIZE - 1))}
                  />
                </s-box>
              </s-grid>
            </s-query-container>
            <s-text color="subdued">Comptez aussi les cartons des commandes pas encore livrées.</s-text>
          </>
        )}
        <s-text type="strong">{quantity === 0 ? "Total : aucune bouteille" : `Total : ${cartonsText(quantity)} = ${bottles(quantity)}`}</s-text>
        <ChoiceButtons>
          <s-button
            {...FILL}
            variant="primary"
            icon="check"
            onClick={submit}
            {...(busy ? { loading: true } : {})}
            {...(ready ? {} : { disabled: true })}
          >
            {adding ? (quantity > 0 ? `Ajouter ${cartonsText(quantity)}` : "Ajouter") : "Enregistrer ce comptage"}
          </s-button>
          <s-button {...FILL} icon="x" onClick={onCancel} {...(busy ? { disabled: true } : {})}>
            Annuler
          </s-button>
        </ChoiceButtons>
      </s-stack>
    </s-box>
  );
}

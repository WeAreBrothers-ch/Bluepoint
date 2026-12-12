import { cartonsOf, isFullCartons, nextCartonQuantity, previousCartonQuantity, quantityFromCartons } from "../../lib/commande/cart";
import { CARTON_SIZE } from "../../lib/commande/types";
import { bottles, cartonsText } from "../../lib/stock/stock";
import { FILL } from "../fill";
import { CartonField } from "./CartonField";

/**
 * Quantité d'un vin, en cartons de 6 bouteilles (le caviste ne vend pas à l'unité).
 * Pas encore choisi : un seul bouton sur toute la largeur, « Ajouter un carton de 6 ».
 * Déjà choisi : −, le nombre de cartons et + ; dessous, le compte en bouteilles et la corbeille pour retirer le vin.
 */

interface QuantityStepperProps {
  readonly productLabel: string;
  readonly quantity: number;
  readonly onSet: (quantity: number) => void;
  readonly onAdd: (delta: number) => void;
}

export function QuantityStepper({ productLabel, quantity, onSet }: QuantityStepperProps) {
  if (quantity === 0) {
    return (
      <s-grid gridTemplateColumns="minmax(0, 1fr)">
        <s-button {...FILL} icon="plus" accessibilityLabel={`Ajouter un carton de ${CARTON_SIZE} bouteilles de ${productLabel}`} onClick={() => onSet(CARTON_SIZE)}>
          {`Ajouter un carton de ${CARTON_SIZE}`}
        </s-button>
      </s-grid>
    );
  }
  // La corbeille a sa propre ligne : à côté du « + », elle le recouvrait sur un petit téléphone, et ajouter un carton retirait le vin.
  return (
    <s-stack direction="block" gap="small-200">
      <s-grid gridTemplateColumns="auto 72px auto" gap="small-200" alignItems="center" justifyContent="start">
        <s-button icon="minus" accessibilityLabel={`Retirer un carton de ${productLabel}`} onClick={() => onSet(previousCartonQuantity(quantity))} />
        <CartonField
          label={`Nombre de cartons de ${CARTON_SIZE} bouteilles de ${productLabel}`}
          cartons={cartonsOf(quantity)}
          onType={(digits) => onSet(quantityFromCartons(digits))}
        />
        <s-button icon="plus" accessibilityLabel={`Ajouter un carton de ${productLabel}`} onClick={() => onSet(nextCartonQuantity(quantity))} />
      </s-grid>
      <s-grid gridTemplateColumns="minmax(0, 1fr) auto" gap="small-200" alignItems="center">
        {isFullCartons(quantity) ? (
          <s-text>{`${cartonsText(quantity)} = ${bottles(quantity)}`}</s-text>
        ) : (
          <s-text tone="caution">Ce n’est pas un carton complet.</s-text>
        )}
        <s-button icon="delete" variant="tertiary" tone="critical" accessibilityLabel={`Retirer ${productLabel} de la commande`} onClick={() => onSet(0)} />
      </s-grid>
    </s-stack>
  );
}

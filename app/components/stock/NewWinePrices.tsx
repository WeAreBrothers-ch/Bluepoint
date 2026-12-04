import { useState } from "react";
import { SUGGESTED_MARKUP_PERCENT, suggestedPublicCents } from "../../lib/prix/pro";
import { centsToMoney, parsePrice } from "../../lib/stock/price";

/**
 * Les deux prix de « Nouveau vin ». Tant qu'on n'a pas touché au prix particulier, il suit le prix pro + 15 % ;
 * dès qu'on l'écrit soi-même, il ne bouge plus (sauf si on le vide).
 */

interface NewWinePricesProps {
  readonly proPrice: string;
  readonly price: string;
  readonly proError: string | undefined;
  readonly priceError: string | undefined;
}

function errorProps(error: string | undefined) {
  return error === undefined ? {} : { error };
}

export function NewWinePrices({ proPrice: startPro, price: startPrice, proError, priceError }: NewWinePricesProps) {
  const [proPrice, setProPrice] = useState(startPro);
  const [price, setPrice] = useState(startPrice);
  // Un prix particulier déjà là (retour après une erreur) est celui qu'on a choisi : on n'y touche plus.
  const [priceTouched, setPriceTouched] = useState(startPrice !== "");

  const changePro = (value: string) => {
    setProPrice(value);
    if (priceTouched) return;
    const pro = parsePrice(value);
    setPrice(pro.ok ? centsToMoney(suggestedPublicCents(pro.cents)) : "");
  };

  return (
    <>
      <s-text-field
        label="Prix pro d’une bouteille (CHF)"
        name="proPrice"
        value={proPrice}
        details="Ex. 25.50. Ce que paient les restaurants et entreprises."
        onInput={(event) => changePro(event.currentTarget.value)}
        {...errorProps(proError)}
      />
      <s-text-field
        label="Prix particulier d’une bouteille (CHF)"
        name="price"
        value={price}
        details={`Proposé à prix pro + ${SUGGESTED_MARKUP_PERCENT}\u00A0% : changez-le si besoin.`}
        onInput={(event) => {
          const value = event.currentTarget.value;
          // Vidé : le prix proposé reprend dès qu'on retouche le prix pro.
          setPriceTouched(value.trim() !== "");
          setPrice(value);
        }}
        {...errorProps(priceError)}
      />
    </>
  );
}

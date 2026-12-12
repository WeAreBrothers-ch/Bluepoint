import { useState } from "react";
import { FILL } from "../fill";

/**
 * Les boutons d'un vin de la page Stock. Tous les jours : « Ajouter » (des cartons arrivent) et « Corriger »
 * (on a compté la cave), côte à côte. Le reste (photo, fiche, prix, retrait) se règle rarement :
 * rangé derrière « Photo, fiche, prix… » pour qu'un téléphone n'affiche pas six boutons par vin.
 */

/** Un réglage rare ; `undefined` si l'app n'en a pas le droit. */
interface RareAction {
  readonly onOpen: () => void;
  readonly loading: boolean;
}

interface StockRowButtonsProps {
  readonly wine: string;
  readonly hasPhoto: boolean;
  /** Vin à recommander : « Ajouter » passe en avant. */
  readonly restock: boolean;
  readonly count: (RareAction & { readonly onCorrect: () => void }) | undefined;
  readonly photo: RareAction | undefined;
  readonly fiche: RareAction | undefined;
  readonly price: RareAction | undefined;
  readonly retire: RareAction | undefined;
}

const loadingProps = (loading: boolean) => (loading ? { loading: true } : {});

export function StockRowButtons({ wine, hasPhoto, restock, count, photo, fiche, price, retire }: StockRowButtonsProps) {
  const [showMore, setShowMore] = useState(false);
  const rare = [photo, fiche, price, retire].filter((action) => action !== undefined);
  return (
    <s-stack direction="block" gap="small-200">
      {count === undefined ? null : (
        <s-grid gridTemplateColumns="minmax(0, 1fr) minmax(0, 1fr)" gap="small-200">
          <s-button
            {...FILL}
            variant={restock ? "primary" : "secondary"}
            icon="plus"
            accessibilityLabel={`Ajouter des cartons de ${wine}`}
            onClick={count.onOpen}
            {...loadingProps(count.loading)}
          >
            Ajouter
          </s-button>
          <s-button
            {...FILL}
            icon="edit"
            accessibilityLabel={`Corriger le nombre de bouteilles de ${wine}`}
            onClick={count.onCorrect}
            {...(count.loading ? { disabled: true } : {})}
          >
            Corriger
          </s-button>
        </s-grid>
      )}
      {rare.length === 0 ? null : showMore ? (
        <s-box padding="small-200" background="subdued" borderRadius="base">
          <s-stack direction="block" gap="small-100">
            {photo === undefined ? null : (
              <s-button {...FILL} variant="tertiary" icon="image" onClick={photo.onOpen} {...loadingProps(photo.loading)}>
                {hasPhoto ? "Changer la photo" : "Ajouter une photo"}
              </s-button>
            )}
            {fiche === undefined ? null : (
              <s-button {...FILL} variant="tertiary" icon="edit" onClick={fiche.onOpen} {...loadingProps(fiche.loading)}>
                Modifier la fiche
              </s-button>
            )}
            {price === undefined ? null : (
              <s-button {...FILL} variant="tertiary" icon="cash-dollar" onClick={price.onOpen} {...loadingProps(price.loading)}>
                Modifier les prix
              </s-button>
            )}
            {retire === undefined ? null : (
              <s-button {...FILL} variant="tertiary" tone="critical" icon="archive" onClick={retire.onOpen} {...loadingProps(retire.loading)}>
                Retirer ce vin de la vente
              </s-button>
            )}
            <s-button {...FILL} variant="tertiary" icon="chevron-up" onClick={() => setShowMore(false)}>
              Fermer
            </s-button>
          </s-stack>
        </s-box>
      ) : (
        <s-grid gridTemplateColumns="minmax(0, 1fr)">
          <s-button
            {...FILL}
            variant="tertiary"
            icon="chevron-down"
            onClick={() => setShowMore(true)}
            {...loadingProps(rare.some((action) => action.loading))}
          >
            Photo, fiche, prix…
          </s-button>
        </s-grid>
      )}
    </s-stack>
  );
}

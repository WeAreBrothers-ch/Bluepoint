import { useState } from "react";
import type { StockItem } from "../../lib/stock/stock";
import { ChoiceButtons } from "../ChoiceButtons";
import { ClientCard } from "../ClientCard";
import { FILL } from "../fill";
import { ChangePanel } from "./ChangePanel";
import { FichePanel } from "./FichePanel";
import { PhotoPanel } from "./PhotoPanel";
import { PricePanel } from "./PricePanel";
import { RetirePanel } from "./RetirePanel";
import { StockCount } from "./StockCount";
import { StockRowHeader } from "./StockRowHeader";
import { useStockRow } from "./useStockRow";

/**
 * Un vin de la page Stock : combien on peut encore en vendre, puis deux boutons.
 * « Ajouter des cartons » quand du vin arrive (cartons, palettes) ; « Corriger le nombre » après avoir compté la cave.
 * Plus rarement, sous « Photo, fiche, prix… » : la photo du site, « Modifier la fiche » pour tout le reste
 * (nom, année, producteur, sorte, pays, région, appellation, contenance, degré, cépages, textes du site),
 * le prix et le retrait de la vente. Chaque bouton ouvre une petite question à la place des boutons, avec « Annuler ».
 */

interface StockRowProps {
  readonly item: StockItem;
  readonly canEdit: boolean;
  /** Le droit d'envoyer des photos a été donné à l'app. */
  readonly canPhoto: boolean;
  /** Les prix pros ont été lus dans Shopify (sinon, pas de « Modifier le prix » : on écraserait sans voir). */
  readonly proPricesKnown: boolean;
  /** Retire le vin de la vente (après confirmation) ; `undefined` si l'app n'en a pas le droit. */
  readonly onRetire?: (item: StockItem) => void;
  readonly retiring?: boolean;
}



export function StockRow({ item, canEdit, canPhoto, proPricesKnown, onRetire, retiring = false }: StockRowProps) {
  const [showMore, setShowMore] = useState(false);
  const {
    panel,
    setPanel,
    imageUrl,
    busy,
    result,
    sendingPhoto,
    photoResult,
    savingPrice,
    priceResult,
    savingFiche,
    ficheResult,
    ficheLoaded,
    ficheFailure,
    setFicheSent,
    submit,
    sendPrice,
    openFiche,
    sendFiche,
    sendPhoto,
  } = useStockRow(item);
  const place = item.place;

  // Le vin à recommander met « Ajouter des cartons » en avant ; sinon, tous les boutons sont discrets.
  const restock = item.level === "epuise" || item.level === "bas";
  const canChange = place !== null && canEdit;
  const canFiche = canPhoto; // même autorisation que « Nouveau vin » et la photo (écrire les produits)
  const canPrice = canFiche && proPricesKnown;
  // Tous les jours : ajouter ou compter les cartons. Le reste (photo, fiche, prix, retrait) se règle rarement :
  // rangé derrière « Modifier ce vin » pour qu'un téléphone n'affiche pas six boutons par vin.
  const moreCount = (canPhoto ? 1 : 0) + (canFiche ? 1 : 0) + (canPrice ? 1 : 0) + (onRetire === undefined ? 0 : 1);
  const buttons = (
    <s-stack direction="block" gap="small-200">
      {canChange ? (
        <ChoiceButtons>
          <s-button {...FILL} variant={restock ? "primary" : "secondary"} icon="plus" onClick={() => setPanel("ajouter")} {...(busy ? { loading: true } : {})}>
            Ajouter des cartons
          </s-button>
          <s-button {...FILL} icon="edit" onClick={() => setPanel("corriger")} {...(busy ? { disabled: true } : {})}>
            Corriger le nombre
          </s-button>
        </ChoiceButtons>
      ) : null}
      {moreCount === 0 ? null : showMore ? (
        <s-box padding="small-200" background="subdued" borderRadius="base">
          <s-stack direction="block" gap="small-100">
            {canPhoto ? (
              <s-button {...FILL} variant="tertiary" icon="image" onClick={() => setPanel("photo")} {...(sendingPhoto ? { loading: true } : {})}>
                {imageUrl === null ? "Ajouter une photo" : "Changer la photo"}
              </s-button>
            ) : null}
            {canFiche ? (
              <s-button {...FILL} variant="tertiary" icon="edit" onClick={openFiche} {...(savingFiche ? { loading: true } : {})}>
                Modifier la fiche
              </s-button>
            ) : null}
            {canPrice ? (
              <s-button {...FILL} variant="tertiary" icon="cash-dollar" onClick={() => setPanel("prix")} {...(savingPrice ? { loading: true } : {})}>
                Modifier les prix
              </s-button>
            ) : null}
            {onRetire === undefined ? null : (
              <s-button {...FILL} variant="tertiary" tone="critical" icon="archive" onClick={() => setPanel("retirer")} {...(retiring ? { loading: true } : {})}>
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
            {...(sendingPhoto || savingFiche || savingPrice || retiring ? { loading: true } : {})}
          >
            Photo, fiche, prix…
          </s-button>
        </s-grid>
      )}
    </s-stack>
  );

  return (
    <ClientCard
      header={
        <StockRowHeader item={item} imageUrl={imageUrl} proPricesKnown={proPricesKnown} />
      }
    >
        <StockCount item={item} />
        {panel === "aucun" ? (
          buttons
        ) : panel === "prix" ? (
          <PricePanel item={item} busy={savingPrice} onSubmit={sendPrice} onCancel={() => setPanel("aucun")} />
        ) : panel === "fiche" ? (
          <FichePanel
            loaded={ficheLoaded}
            saving={savingFiche}
            failure={ficheFailure}
            onSubmit={sendFiche}
            onCancel={() => {
              setFicheSent(false);
              setPanel("aucun");
            }}
          />
        ) : panel === "photo" ? (
          <PhotoPanel item={item} busy={sendingPhoto} onSubmit={sendPhoto} onCancel={() => setPanel("aucun")} />
        ) : panel === "retirer" ? (
          <RetirePanel
            item={item}
            busy={retiring}
            onConfirm={() => {
              onRetire?.(item);
              setPanel("aucun");
            }}
            onCancel={() => setPanel("aucun")}
          />
        ) : (
          <ChangePanel
            item={item}
            intent={panel}
            busy={busy}
            onSubmit={(quantity) => submit(panel, quantity)}
            onCancel={() => setPanel("aucun")}
          />
        )}
        {result === undefined ? null : <s-banner tone={result.ok ? "success" : "critical"} heading={result.message} />}
        {priceResult === undefined ? null : <s-banner tone={priceResult.ok ? "success" : "critical"} heading={priceResult.message} />}
        {photoResult === undefined ? null : <s-banner tone={photoResult.ok ? "success" : "critical"} heading={photoResult.message} />}
        {panel === "aucun" && ficheResult?.ok ? <s-banner tone="success" heading={ficheResult.message} /> : null}
    </ClientCard>
  );
}

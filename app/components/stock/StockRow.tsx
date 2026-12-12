import type { StockItem } from "../../lib/stock/stock";
import { ClientCard } from "../ClientCard";
import { ChangePanel } from "./ChangePanel";
import { FichePanel } from "./FichePanel";
import { PhotoPanel } from "./PhotoPanel";
import { PricePanel } from "./PricePanel";
import { RetirePanel } from "./RetirePanel";
import { StockCount } from "./StockCount";
import { StockRowButtons } from "./StockRowButtons";
import { StockRowHeader } from "./StockRowHeader";
import { useStockRow } from "./useStockRow";

/**
 * Un vin de la page Stock : combien on peut encore en vendre, puis deux boutons.
 * « Ajouter » quand du vin arrive (cartons, palettes) ; « Corriger » après avoir compté la cave.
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

  // Le vin à recommander met « Ajouter » en avant ; sinon, tous les boutons sont discrets.
  const restock = item.level === "epuise" || item.level === "bas";
  const canChange = place !== null && canEdit;
  const canFiche = canPhoto; // même autorisation que « Nouveau vin » et la photo (écrire les produits)
  const canPrice = canFiche && proPricesKnown;
  const buttons = (
    <StockRowButtons
      wine={item.label}
      hasPhoto={imageUrl !== null}
      restock={restock}
      count={canChange ? { onOpen: () => setPanel("ajouter"), onCorrect: () => setPanel("corriger"), loading: busy } : undefined}
      photo={canPhoto ? { onOpen: () => setPanel("photo"), loading: sendingPhoto } : undefined}
      fiche={canFiche ? { onOpen: openFiche, loading: savingFiche } : undefined}
      price={canPrice ? { onOpen: () => setPanel("prix"), loading: savingPrice } : undefined}
      retire={onRetire === undefined ? undefined : { onOpen: () => setPanel("retirer"), loading: retiring }}
    />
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

import { useEffect, useMemo, useState } from "react";
import { useFetcher } from "react-router";
import type { FicheLoadResult, FicheResult, FicheValues } from "../../lib/stock/fiche";
import type { PhotoResult } from "../../lib/stock/photo";
import type { PriceResult } from "../../lib/stock/price";
import type { StockActionResult, StockIntent, StockItem } from "../../lib/stock/stock";
import type { PriceChoice } from "./PricePanel";

/**
 * La logique d'un vin de la page Stock : le panneau ouvert, les envois à Shopify (cartons, prix, fiche, photo)
 * et leurs réponses. L'affichage est dans StockRow.
 */

export type Panel = "aucun" | StockIntent | "photo" | "prix" | "fiche" | "retirer";

export interface StockRowState {
  /** Le panneau ouvert sous le vin (« aucun » : les boutons). */
  readonly panel: Panel;
  readonly setPanel: (panel: Panel) => void;
  /** La photo du vin, ou celle qui vient d'être envoyée le temps que Shopify la prépare. */
  readonly imageUrl: string | null;
  readonly busy: boolean;
  readonly result: StockActionResult | undefined;
  readonly sendingPhoto: boolean;
  readonly photoResult: PhotoResult | undefined;
  readonly savingPrice: boolean;
  readonly priceResult: PriceResult | undefined;
  readonly savingFiche: boolean;
  readonly ficheResult: FicheResult | undefined;
  readonly ficheLoaded: FicheLoadResult | undefined;
  readonly ficheFailure: Extract<FicheResult, { readonly ok: false }> | undefined;
  readonly setFicheSent: (sent: boolean) => void;
  readonly submit: (intent: StockIntent, quantity: number) => void;
  readonly sendPrice: (choice: PriceChoice) => void;
  readonly openFiche: () => void;
  readonly sendFiche: (values: FicheValues) => void;
  readonly sendPhoto: (photo: File) => void;
}

export function useStockRow(item: StockItem): StockRowState {
  const [chosenPanel, setPanel] = useState<Panel>("aucun");
  const fetcher = useFetcher<StockActionResult>({ key: `stock-${item.variantId}` });
  const photoFetcher = useFetcher<PhotoResult>({ key: `photo-${item.productId}` });
  const priceFetcher = useFetcher<PriceResult>({ key: `prix-${item.variantId}` });
  const ficheLoader = useFetcher<FicheLoadResult>({ key: `fiche-lue-${item.productId}` });
  const ficheFetcher = useFetcher<FicheResult>({ key: `fiche-${item.productId}` });
  // Vrai après « Enregistrer la fiche » : une ancienne erreur ne s'affiche pas quand on rouvre la fiche.
  const [ficheSent, setFicheSent] = useState(false);
  // Shopify prépare la photo quelques secondes : en attendant, on montre celle qui vient d'être envoyée.
  const [sentPhoto, setSentPhoto] = useState<File | null>(null);
  const sentUrl = useMemo(() => (sentPhoto === null ? null : URL.createObjectURL(sentPhoto)), [sentPhoto]);
  useEffect(() => () => (sentUrl === null ? undefined : URL.revokeObjectURL(sentUrl)), [sentUrl]);
  const busy = fetcher.state !== "idle";
  const sendingPhoto = photoFetcher.state !== "idle";
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const photoResult = photoFetcher.state === "idle" ? photoFetcher.data : undefined;
  const savingPrice = priceFetcher.state !== "idle";
  const priceResult = priceFetcher.state === "idle" ? priceFetcher.data : undefined;
  const savingFiche = ficheFetcher.state !== "idle";
  const ficheResult = ficheFetcher.state === "idle" ? ficheFetcher.data : undefined;
  const ficheLoaded = ficheLoader.state === "idle" ? ficheLoader.data : undefined;
  const ficheFailure = ficheSent && ficheResult !== undefined && !ficheResult.ok ? ficheResult : undefined;
  // Fiche enregistrée : elle se referme, et la liste se recharge avec le nouveau nom.
  const panel: Panel = chosenPanel === "fiche" && ficheSent && ficheResult?.ok === true ? "aucun" : chosenPanel;
  const imageUrl = item.imageUrl ?? (photoResult?.ok ? sentUrl : null);
  const place = item.place;

  const submit = (intent: StockIntent, quantity: number) => {
    if (place === null) return;
    void fetcher.submit(
      {
        intent,
        inventoryItemId: place.inventoryItemId,
        locationId: place.locationId,
        quantity: String(quantity),
        expected: String(intent === "ajouter" ? item.available : item.onHand),
        key: crypto.randomUUID(),
      },
      { method: "post" },
    );
    setPanel("aucun");
  };

  const sendPrice = (choice: PriceChoice) => {
    void priceFetcher.submit({ intent: "prix", productId: item.productId, variantId: item.variantId, ...choice }, { method: "post" });
    setPanel("aucun");
  };

  const numericProductId = item.productId.slice(item.productId.lastIndexOf("/") + 1);
  const openFiche = () => {
    // Relue à chaque ouverture : on part toujours de ce qui est en ligne.
    void ficheLoader.load(`/app/stock/${numericProductId}/fiche`);
    setFicheSent(false);
    setPanel("fiche");
  };

  const sendFiche = (values: FicheValues) => {
    void ficheFetcher.submit({ intent: "fiche", productId: item.productId, ...values }, { method: "post" });
    setFicheSent(true);
  };

  const sendPhoto = (photo: File) => {
    const data = new FormData();
    data.set("intent", "photo");
    data.set("productId", item.productId);
    data.set("title", item.label);
    data.set("photo", photo, "photo.jpg");
    void photoFetcher.submit(data, { method: "post", encType: "multipart/form-data" });
    setSentPhoto(photo);
    setPanel("aucun");
  };


  return {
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
  };
}

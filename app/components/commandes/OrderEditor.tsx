import { useEffect, useMemo, useRef, useState } from "react";
import { useFetcher } from "react-router";
import { addQuantity, setQuantity, type Quantities } from "../../lib/commande/cart";
import type { ProductOption, VariantGid } from "../../lib/commande/types";
import { quantitiesFromLines, type OrderChangeResult } from "../../lib/commandes/change";
import type { OrderDetail } from "../../lib/commandes/detail";
import { HAND_LINES_FIELD, handQuantitiesFromLines, isHandWrittenWine, setHandQuantity, type HandQuantities } from "../../lib/commandes/hand-lines";
import { ChoiceButtons } from "../ChoiceButtons";
import { FILL } from "../fill";
import { ProductList } from "../commande/ProductList";
import { bottlesText } from "../commande/ProductRow";
import { OrderBar } from "../mobile/OrderBar";
import { HandWrittenWines } from "./HandWrittenWines";
import { fetcherKey, ResultBanner } from "./OrderChange";

/** « Modifier les vins » d'une commande pas encore livrée : le même choix des vins que « Prendre une commande ». */

interface OrderEditorProps {
  readonly detail: OrderDetail;
  readonly products: readonly ProductOption[];
  readonly truncated: boolean;
  readonly onClose: () => void;
}

export function OrderEditor({ detail, products, truncated, onClose }: OrderEditorProps) {
  const fetcher = useFetcher<OrderChangeResult>({ key: fetcherKey(detail.task.orderId) });
  const initial = useMemo(() => quantitiesFromLines(detail.lines), [detail.lines]);
  const [quantities, setQuantities] = useState<Quantities>(initial);
  const initialHand = useMemo(() => handQuantitiesFromLines(detail.lines), [detail.lines]);
  const [handQuantities, setHandQuantities] = useState<HandQuantities>(initialHand);
  const [submitted, setSubmitted] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const busy = fetcher.state !== "idle";
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  // Les bouteilles déjà réservées pour cette commande restent à elle : on les compte comme disponibles.
  const editable = useMemo(
    () => products.map((product) => (product.available === null ? product : { ...product, available: product.available + (initial[product.variantId] ?? 0) })),
    [products, initial],
  );
  const handWines = useMemo(() => detail.lines.filter(isHandWrittenWine), [detail.lines]);
  // Frais et autres articles écrits à la main, pas en cartons : ils restent tels quels.
  const fixedLines = detail.lines.filter((line) => line.variantId === null && !isHandWrittenWine(line));
  const totalBottles = [...Object.values(quantities), ...Object.values(handQuantities)].reduce((sum, quantity) => sum + quantity, 0);
  const handBlock =
    handWines.length === 0 ? undefined : (
      <HandWrittenWines wines={handWines} quantities={handQuantities} onSet={(lineItemId, quantity) => setHandQuantities((current) => setHandQuantity(current, lineItemId, quantity))} />
    );

  useEffect(() => {
    if (submitted && result?.ok === true && result.intent === "modifier") onClose();
  }, [submitted, result, onClose]);

  return (
    <>
      <ProductList
        heading="Modifier les vins"
        audience={detail.task.isPro ? "pro" : "particulier"}
        products={editable}
        truncated={truncated}
        quantities={quantities}
        onSet={(variantId: VariantGid, quantity: number) => setQuantities((current) => setQuantity(current, variantId, quantity))}
        onAdd={(variantId: VariantGid, delta: number) => setQuantities((current) => addQuantity(current, variantId, delta))}
        {...(handBlock === undefined ? {} : { extra: handBlock })}
      />
      <div ref={endRef}>
        <s-section>
          <s-stack direction="block" gap="base">
            {fixedLines.length === 0 ? null : (
              <s-text color="subdued">{`Ne change pas ici\u202F: ${fixedLines.map((line) => line.name).join(", ")}.`}</s-text>
            )}
            <s-text color="subdued">Le total est recalculé à l’enregistrement.</s-text>
            <ChoiceButtons>
              <s-button
                {...FILL}
                variant="primary"
                icon="check"
                onClick={() => {
                  setSubmitted(true);
                  const wanted = { intent: "modifier", orderId: detail.task.orderId, quantities: JSON.stringify(quantities) };
                  fetcher.submit({ ...wanted, [HAND_LINES_FIELD]: JSON.stringify(handQuantities) }, { method: "post" });
                }}
                {...(busy ? { loading: true } : {})}
              >
                Enregistrer les changements
              </s-button>
              <s-button {...FILL} icon="x" onClick={onClose} {...(busy ? { disabled: true } : {})}>
                Laisser comme avant
              </s-button>
            </ChoiceButtons>
            {submitted && result !== undefined && !result.ok ? <ResultBanner result={result} /> : null}
          </s-stack>
        </s-section>
      </div>
      <OrderBar summary={bottlesText(totalBottles)} amount={null} action="Continuer" target={endRef} end={endRef} />
    </>
  );
}

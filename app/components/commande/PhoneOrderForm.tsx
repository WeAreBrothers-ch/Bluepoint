import { useMemo, useRef } from "react";
import type { PhoneOrderOutcome } from "../../lib/commande/outcome";
import type { PhoneOrderErrors } from "../../lib/commande/schema";
import { computeTotals, stockWarnings } from "../../lib/commande/totals";
import { expectedShippingCents } from "../../lib/commande/shipping";
import type { CustomerOption, ProductOption } from "../../lib/commande/types";
import { formatChf } from "../../lib/format/money";
import type { IsoDate } from "../../lib/metafields/definitions";
import { OrderBar } from "../mobile/OrderBar";
import { CustomerPicker } from "./CustomerPicker";
import { DeliveryAndPayment } from "./DeliveryFields";
import { OrderOutcomeBanner } from "./OrderOutcomeBanner";
import { OrderSummary, type PriceSource } from "./OrderSummary";
import { ProductList } from "./ProductList";
import { bottlesText } from "./ProductRow";
import { usePhoneOrder, type Submission } from "./usePhoneOrder";

/** Prendre une commande, dans l'ordre d'un appel : client, vins, livraison et paiement (déjà remplis), récapitulatif. */

interface PhoneOrderFormProps {
  readonly products: readonly ProductOption[];
  readonly truncated: boolean;
  readonly paymentTermDays: number;
  readonly today: IsoDate;
  /** Client déjà choisi (venu de sa fiche), ou null. */
  readonly initialCustomer: CustomerOption | null;
  readonly outcome: PhoneOrderOutcome | undefined;
  readonly submitting: boolean;
  readonly onSubmit: (submission: Submission) => void;
}

const NO_ERRORS: PhoneOrderErrors = {};

export function PhoneOrderForm(props: PhoneOrderFormProps) {
  const order = usePhoneOrder(props.today, props.onSubmit, props.initialCustomer);
  const { state, dispatch } = order;
  // Où mène la barre du total, sur téléphone : le client s'il manque, sinon la livraison et le récapitulatif.
  const clientRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const errors = props.outcome?.kind === "invalide" ? props.outcome.errors : NO_ERRORS;
  const prices = order.priceResult?.ok ? order.priceResult.prices : null;

  const unitOverrides = useMemo(() => new Map(Object.entries(prices?.unitCents ?? {})), [prices]);
  const totals = useMemo(
    () => computeTotals(order.lines, props.products, unitOverrides),
    [order.lines, props.products, unitOverrides],
  );
  const warnings = useMemo(() => stockWarnings(order.lines, props.products), [order.lines, props.products]);
  // Remise sur la commande : écart entre les lignes et le sous-total calculé par Shopify.
  const discountCents = prices === null ? 0 : Math.max(0, totals.subtotalCents - prices.subtotalCents);
  const shippingCents = prices?.shippingCents ?? expectedShippingCents(state.mode, totals.totalQuantity);
  const totalCents = totals.subtotalCents - discountCents + shippingCents;

  const priceSource: PriceSource =
    state.customer === null || order.lines.length === 0
      ? "normal"
      : order.priceResult === null
        ? "calcul"
        : order.priceResult.ok
          ? "client"
          : "indisponible";

  const missing =
    state.customer === null
      ? "Choisissez d’abord le client (étape 1)."
      : order.lines.length === 0
        ? "Ajoutez au moins un vin (étape 2)."
        : null;

  return (
    <s-stack direction="block" gap="base">
      <div ref={clientRef}>
        <CustomerPicker
          customer={state.customer}
          b2bLocationId={state.b2bLocationId}
          products={props.products}
          error={errors.customerId ?? errors.b2b}
          onSelect={(customer) => dispatch({ type: "client", customer })}
          onSelectB2b={(locationId) => dispatch({ type: "b2b", locationId })}
          onRepeat={(lines) => dispatch({ type: "reprendre", lines })}
        />
      </div>
      <ProductList
        products={props.products}
        truncated={props.truncated}
        quantities={state.quantities}
        onSet={order.setQuantity}
        onAdd={order.addQuantity}
        audience={state.customer === null ? null : state.customer.isPro ? "pro" : "particulier"}
      />
      <div ref={endRef}>
        <s-stack direction="block" gap="base">
          <DeliveryAndPayment
            requestedDate={state.requestedDate}
            deadline={state.deadline}
            deadlineShown={state.deadlineShown || errors.deadline !== undefined}
            mode={state.mode}
            note={state.note}
            today={props.today}
            errors={errors}
            onRequestedDate={(value) => dispatch({ type: "date_souhaitee", value })}
            onDeadline={(value) => dispatch({ type: "date_limite", value })}
            onDeadlineShown={(shown) => dispatch({ type: "limite_visible", shown })}
            onMode={(mode) => dispatch({ type: "mode", mode })}
            onNote={(value) => dispatch({ type: "note", value })}
            payment={state.payment}
            paymentTermDays={props.paymentTermDays}
            error={errors.payment}
            onPayment={(payment) => dispatch({ type: "paiement", payment })}
          />
          <OrderSummary
            totals={totals}
            discountCents={discountCents}
            shippingCents={state.mode === "retrait" ? null : shippingCents}
            totalCents={totalCents}
            warnings={warnings}
            priceSource={priceSource}
            linesError={errors.lines}
            missing={missing}
            submitting={props.submitting}
            onSubmit={order.submit}
            outcome={props.outcome === undefined ? null : <OrderOutcomeBanner outcome={props.outcome} />}
          />
        </s-stack>
      </div>
      {order.lines.length === 0 ? null : (
        <OrderBar
          summary={bottlesText(totals.totalQuantity)}
          amount={priceSource === "calcul" ? "Calcul du prix…" : formatChf(totalCents)}
          action={state.customer === null ? "Choisir le client" : "Continuer"}
          target={state.customer === null ? clientRef : endRef}
          end={endRef}
        />
      )}
    </s-stack>
  );
}

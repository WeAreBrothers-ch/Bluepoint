import { useState } from "react";
import { useFetcher } from "react-router";
import type { ChangeRules, OrderChangeResult } from "../../lib/commandes/change";
import type { OrderDetail } from "../../lib/commandes/detail";
import { formatChf } from "../../lib/format/money";
import { ChoiceButtons } from "../ChoiceButtons";
import { FILL } from "../fill";

/**
 * Le client change d'avis sur une commande pas encore livrée : « Modifier les vins » (le même choix
 * des vins que « Prendre une commande ») ou « Annuler la commande », toujours avec une confirmation.
 * Les deux écrans partagent le même envoi, pour que le résultat reste affiché après la fermeture.
 */

/** Le même envoi pour « Modifier » et « Annuler ». */
export const fetcherKey = (orderId: string) => `commande-change-${orderId}`;

interface OrderChangeSectionProps {
  readonly detail: OrderDetail;
  readonly rules: ChangeRules;
  readonly onEdit: () => void;
}

export function ResultBanner({ result }: { readonly result: OrderChangeResult }) {
  return (
    <s-banner tone={result.ok ? "success" : "critical"} heading={result.message}>
      {result.ok && result.intent === "annuler" ? <s-button href="/app">Retour aux livraisons</s-button> : null}
    </s-banner>
  );
}

export function OrderChangeSection({ detail, rules, onEdit }: OrderChangeSectionProps) {
  const fetcher = useFetcher<OrderChangeResult>({ key: fetcherKey(detail.task.orderId) });
  const [confirming, setConfirming] = useState(false);
  const busy = fetcher.state !== "idle";
  const result = fetcher.state === "idle" ? fetcher.data : undefined;
  const cancelled = result?.ok === true && result.intent === "annuler";
  const total = detail.totalCents === null ? "" : ` de ${formatChf(detail.totalCents)}`;

  if (cancelled) {
    return (
      <s-section>
        <ResultBanner result={result} />
      </s-section>
    );
  }

  return (
    <s-section heading="Changer ou annuler la commande">
      <s-stack direction="block" gap="base">
        {confirming ? (
          <s-box padding="base" background="subdued" borderRadius="base">
            <s-stack direction="block" gap="small-200">
              <s-text type="strong">{`Annuler la commande ${detail.task.name}\u202F?`}</s-text>
              <s-text>Les bouteilles retournent en cave, et la commande disparaît de « Livraisons ».</s-text>
              {rules.paid ? (
                <s-text>{`Le client a déjà payé${total}. S’il a payé par carte sur le site, l’argent lui revient tout seul. S’il a payé par virement, en espèces ou par TWINT, rendez-lui l’argent vous-même.`}</s-text>
              ) : null}
              <ChoiceButtons>
                <s-button
                  {...FILL}
                  variant="primary"
                  tone="critical"
                  icon="x"
                  onClick={() => {
                    setConfirming(false);
                    fetcher.submit({ intent: "annuler", orderId: detail.task.orderId }, { method: "post" });
                  }}
                >
                  Oui, annuler la commande
                </s-button>
                <s-button {...FILL} onClick={() => setConfirming(false)}>Non, garder la commande</s-button>
              </ChoiceButtons>
            </s-stack>
          </s-box>
        ) : (
          <s-stack direction="block" gap="small-200">
            <ChoiceButtons>
              {rules.canEdit ? (
                <s-button {...FILL} icon="edit" onClick={onEdit} {...(busy ? { disabled: true } : {})}>
                  Modifier les vins
                </s-button>
              ) : null}
              <s-button {...FILL} tone="critical" icon="x" onClick={() => setConfirming(true)} {...(busy ? { loading: true } : {})}>
                Annuler la commande
              </s-button>
            </ChoiceButtons>
            {rules.editBlocked === null ? null : <s-text color="subdued">{rules.editBlocked}</s-text>}
          </s-stack>
        )}
        {result === undefined ? null : <ResultBanner result={result} />}
      </s-stack>
    </s-section>
  );
}

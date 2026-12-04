import { useFetcher } from "react-router";

/** Un bandeau AbaNinja de la fiche commande (bon de livraison, facture d'un particulier) et son bouton éventuel. */

interface AbaNinjaLineAction {
  /** Intention envoyée à l'action de la page. */
  readonly intent: string;
  readonly label: string;
}

interface AbaNinjaLineProps {
  readonly text: string;
  readonly tone: "success" | "info" | "warning" | "critical";
  readonly orderId: string;
  /** null : pas de bouton. */
  readonly action: AbaNinjaLineAction | null;
}

interface AbaNinjaLineAnswer {
  readonly ok: boolean;
  readonly message: string;
}

export function AbaNinjaLine({ text, tone, orderId, action }: AbaNinjaLineProps) {
  const fetcher = useFetcher<AbaNinjaLineAnswer>({ key: `${action?.intent ?? "abaninja"}-${orderId}` });
  const busy = fetcher.state !== "idle";
  const failed = fetcher.state === "idle" && fetcher.data?.ok === false ? fetcher.data.message : null;

  return (
    <s-section>
      <s-stack direction="block" gap="small-200">
        <s-banner tone={tone} heading={text}>
          {action === null ? null : (
            <s-button loading={busy} onClick={() => fetcher.submit({ intent: action.intent, orderId }, { method: "post" })}>
              {action.label}
            </s-button>
          )}
        </s-banner>
        {failed === null ? null : <s-banner tone="critical" heading={failed} />}
      </s-stack>
    </s-section>
  );
}

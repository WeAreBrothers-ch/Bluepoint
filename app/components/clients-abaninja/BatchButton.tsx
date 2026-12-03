import { useEffect, useRef, useState } from "react";
import type { ClientsAbaNinjaResult } from "../../lib/clients-abaninja/actions.server";
import { continuesBatch } from "../../lib/clients-abaninja/page-text";
import { FILL } from "../fill";
import { ResultBanner } from "./ResultBanner";
import { useClientsAction, type ClientsAction } from "./useClientsAction";

/**
 * « Relier les N » / « Créer les N » : demande une confirmation, puis traite les fiches par paquets de 15 et envoie
 * la suite toute seule tant qu'un paquet avance. Le dernier compte rendu reste affiché pendant le paquet suivant.
 */

type BatchIntent = "relier_tous" | "creer_tous";

interface BatchButtonProps {
  readonly intent: BatchIntent;
  readonly label: string;
  /** La question de confirmation et ce qui se passera. */
  readonly question: string;
  readonly detail: string;
}

/** Envoie le paquet suivant quand un résultat de ce lot le demande ; renvoie le dernier compte rendu du lot. */
function useChainedBatch(intent: BatchIntent, action: ClientsAction): ClientsAbaNinjaResult | undefined {
  const result = action.result?.intent === intent ? action.result : undefined;
  // Un résultat déjà là à l'ouverture de la page ne relance rien : seul un envoi fait ici enchaîne.
  const handled = useRef<ClientsAbaNinjaResult | undefined>(result);
  const [latest, setLatest] = useState<ClientsAbaNinjaResult | undefined>(undefined);
  const { submit } = action;
  useEffect(() => {
    if (result === undefined || result === handled.current) return;
    handled.current = result;
    setLatest(result);
    if (continuesBatch(result) && result.batch !== null) submit({ intent, deja: String(result.batch.done) });
  }, [result, intent, submit]);
  return latest;
}

export function BatchButton({ intent, label, question, detail }: BatchButtonProps) {
  const action = useClientsAction();
  const [confirming, setConfirming] = useState(false);
  const latest = useChainedBatch(intent, action);
  const running = action.pendingIntent === intent;
  const start = () => {
    setConfirming(false);
    action.submit({ intent });
  };
  return (
    <s-box paddingBlockEnd="base">
      <s-stack direction="block" gap="small-200">
        {confirming ? (
          <s-box padding="base" background="subdued" borderRadius="base">
            <s-stack direction="block" gap="small-200">
              <s-text type="strong">{question}</s-text>
              <s-text>{detail}</s-text>
              <s-grid gridTemplateColumns="minmax(0, 1fr)" gap="small-200">
                <s-button {...FILL} variant="primary" onClick={start}>
                  Oui, continuer
                </s-button>
                <s-button {...FILL} onClick={() => setConfirming(false)}>
                  Non, annuler
                </s-button>
              </s-grid>
            </s-stack>
          </s-box>
        ) : (
          <s-grid gridTemplateColumns="minmax(0, 1fr)">
            <s-button
              {...FILL}
              variant="primary"
              onClick={() => setConfirming(true)}
              {...(running ? { loading: true } : {})}
              {...(action.busy ? { disabled: true } : {})}
            >
              {label}
            </s-button>
          </s-grid>
        )}
        {running && latest !== undefined && continuesBatch(latest) ? (
          <s-banner tone="info" heading={latest.message} />
        ) : (
          <ResultBanner result={running ? undefined : latest} />
        )}
      </s-stack>
    </s-box>
  );
}

import type { CustomerHit } from "../../lib/commande/customer-hits";
import { ClientKindBadge } from "../ClientKindBadge";
import { TouchButton } from "./TouchButton";

/** Résultats de la recherche de clients : l'entreprise ou le nom en gros, puis de quoi reconnaître le bon client. */

interface CustomerHitsProps {
  readonly hits: readonly CustomerHit[];
  readonly openingId: string | null;
  readonly onPick: (hit: CustomerHit) => void;
}

export function CustomerHits({ hits, openingId, onPick }: CustomerHitsProps) {
  return (
    <s-stack direction="block" gap="small-200">
      {hits.map((hit) => (
        <TouchButton key={hit.id} label={`Choisir ${hit.title}`} onPress={() => onPick(hit)} disabled={openingId !== null} fill>
          <s-stack direction="block" gap="none">
            <s-stack direction="inline" gap="small-200" alignItems="center">
              <s-text type="strong">{hit.title}</s-text>
              <ClientKindBadge isPro={hit.isPro} />
              {openingId === hit.id ? <s-spinner accessibilityLabel="Ouverture de la fiche" size="base" /> : null}
            </s-stack>
            {hit.details === "" ? null : <s-text color="subdued">{hit.details}</s-text>}
          </s-stack>
        </TouchButton>
      ))}
    </s-stack>
  );
}

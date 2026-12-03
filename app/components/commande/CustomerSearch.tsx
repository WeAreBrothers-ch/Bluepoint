import { useState } from "react";
import type { CustomerHit } from "../../lib/commande/customer-hits";
import { MIN_SEARCH_LENGTH } from "../../lib/commande/customers";
import { prefillFromSearch } from "../../lib/commande/new-customer";
import type { CustomerOption } from "../../lib/commande/types";
import { CustomerHits } from "./CustomerHits";
import { NewCustomerForm } from "./NewCustomerForm";
import { useCustomerHits } from "./useCustomerHits";
import { useOpenCustomer } from "./useOpenCustomer";

/**
 * Recherche d'un client (entreprise, nom, téléphone, e-mail, localité) : les résultats changent à chaque lettre,
 * dans le répertoire de tous les clients lu à l'ouverture. Un nouveau client se crée ici même.
 */

interface CustomerSearchProps {
  readonly error: string | undefined;
  readonly onSelect: (customer: CustomerOption) => void;
}

export function CustomerSearch({ error, onSelect }: CustomerSearchProps) {
  const [term, setTerm] = useState("");
  const [creating, setCreating] = useState(false);
  const typed = term.trim();
  const view = useCustomerHits(typed);
  const opening = useOpenCustomer(onSelect);

  if (creating) {
    return <NewCustomerForm initial={prefillFromSearch(term)} onCreated={onSelect} onCancel={() => setCreating(false)} />;
  }

  const pick = (hit: CustomerHit) => {
    if (hit.customer === null) opening.open(hit.id);
    else onSelect(hit.customer);
  };

  return (
    <s-stack direction="block" gap="small-200">
      <s-search-field
        label={"Qui commande ?"}
        placeholder="Ex. Monnier ou 079 123 45 67"
        details="Entreprise, nom, téléphone, e-mail ou localité"
        value={term}
        onInput={(event) => setTerm(event.currentTarget.value)}
        {...(error === undefined ? {} : { error })}
      />
      {typed.length > 0 && typed.length < MIN_SEARCH_LENGTH ? (
        <s-text color="subdued">Tapez au moins 2 lettres ou chiffres.</s-text>
      ) : null}
      {view.searching ? <s-text color="subdued">Recherche…</s-text> : null}
      {view.error === null ? null : <s-banner tone="critical" heading={view.error} />}
      {opening.error === null ? null : <s-banner tone="critical" heading={opening.error} />}
      {view.degraded ? (
        <s-text color="subdued">La liste des clients n’a pas pu être lue en entier : seule la recherche de Shopify répond.</s-text>
      ) : null}
      {view.approximate ? <s-text color="subdued">{"Aucun client à ce nom exact. Noms proches :"}</s-text> : null}
      {view.nothing ? (
        <s-text>Aucun client trouvé. Essayez son numéro de téléphone, sa localité ou le nom de son entreprise, ou créez sa fiche.</s-text>
      ) : null}
      <CustomerHits hits={view.hits} openingId={opening.openingId} onPick={pick} />
      {view.more > 0 ? (
        <s-text color="subdued">{`Et ${view.more} autres. Ajoutez un mot (localité, prénom…) pour affiner.`}</s-text>
      ) : null}
      <s-stack direction="inline">
        <s-button icon="person-add" onClick={() => setCreating(true)}>
          Nouveau client
        </s-button>
      </s-stack>
    </s-stack>
  );
}

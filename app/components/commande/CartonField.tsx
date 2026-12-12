import { useState } from "react";

/**
 * Le nombre de cartons, entre − et +. Un champ simple plutôt que celui de Polaris, qui ajoute sur un téléphone
 * ses propres − et + à l'intérieur : quatre boutons côte à côte, dont deux coupés.
 *
 * Toucher le champ sélectionne le nombre : on tape le nouveau par-dessus. Vider le champ ne change rien
 * tant qu'aucun chiffre n'est tapé ; sans cela, effacer « 1 » pour écrire « 3 » retirait le vin de la commande.
 */
interface CartonFieldProps {
  readonly label: string;
  readonly cartons: number;
  readonly onType: (digits: string) => void;
}

export function CartonField({ label, cartons, onType }: CartonFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      className="bp-count"
      type="text"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      value={draft ?? String(cartons)}
      onFocus={(event) => event.currentTarget.select()}
      onBlur={() => setDraft(null)}
      onChange={(event) => {
        const digits = event.currentTarget.value.replace(/\D/g, "");
        setDraft(digits);
        if (digits !== "") onType(digits);
      }}
    />
  );
}

import { useState, type FormEvent } from "react";

/**
 * Recherche d'une page de liste : le champ, et sa loupe à côté plutôt qu'un bouton pleine largeur dessous.
 * Sur un téléphone, la première fiche remonte d'autant. La touche « Rechercher » du clavier marche aussi.
 */
interface SearchFormProps {
  readonly label: string;
  readonly placeholder: string;
  /** Ce qu'on peut taper, ex. « Nom, entreprise, ville, téléphone ou e-mail ». */
  readonly hint: string;
  /** La recherche affichée en ce moment. */
  readonly initialTerm: string;
  readonly onSearch: (term: string) => void;
}

export function SearchForm({ label, placeholder, hint, initialTerm, onSearch }: SearchFormProps) {
  const [term, setTerm] = useState(initialTerm);
  const search = (event: FormEvent) => {
    event.preventDefault();
    onSearch(term);
  };
  return (
    <form onSubmit={search}>
      <s-stack direction="block" gap="small-200">
        <s-grid gridTemplateColumns="minmax(0, 1fr) auto" gap="small-200" alignItems="end">
          <s-search-field label={label} placeholder={placeholder} value={term} onInput={(event) => setTerm(event.currentTarget.value)} />
          <s-button type="submit" icon="search" accessibilityLabel={label} />
        </s-grid>
        <s-text color="subdued">{hint}</s-text>
      </s-stack>
    </form>
  );
}

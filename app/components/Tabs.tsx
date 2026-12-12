import { Link } from "react-router";

/**
 * Onglets d'une page (« Aujourd'hui / Semaine / Toutes », « Pas payées / Payées / Toutes »…). Chaque onglet est un lien :
 * la vue vit dans l'adresse. L'onglet ouvert est en gras et souligné ; pas de coche, elle débordait du bouton sur un téléphone.
 */

export interface TabItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  /** Nom complet, lu par les lecteurs d'écran (« Toutes » → « Toutes les commandes »). */
  readonly title?: string;
}

interface TabsProps {
  /** Ce que les onglets changent, ex. « Factures affichées ». */
  readonly label: string;
  readonly tabs: readonly TabItem[];
  readonly current: string;
}

export function Tabs({ label, tabs, current }: TabsProps) {
  return (
    <nav className="bp-tabs" aria-label={label}>
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          to={tab.href}
          className="bp-tab"
          {...(tab.title === undefined ? {} : { "aria-label": tab.title })}
          {...(tab.id === current ? { "aria-current": "page" as const } : {})}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

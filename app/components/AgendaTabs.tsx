import { AGENDA_VIEWS } from "../lib/agenda/views";
import type { AgendaView } from "../lib/agenda/types";
import { TITRES } from "../lib/titres";
import { Tabs, type TabItem } from "./Tabs";

/**
 * Onglets de « Livraisons » : « Aujourd’hui », « Semaine », et « Toutes » qui ouvre « Toutes les commandes »
 * (l'historique, avec la recherche). Les mêmes onglets en haut de « Toutes les commandes » : on passe de l'un
 * à l'autre sans menu.
 */
export type LivraisonsTab = AgendaView | "toutes";

const TABS: readonly TabItem[] = [
  ...AGENDA_VIEWS.map((view) => ({ id: view.id, label: view.label, href: `/app?vue=${view.id}` })),
  { id: "toutes", label: "Toutes", href: "/app/commandes", title: TITRES.commandes },
];

export function AgendaTabs({ current }: { readonly current: LivraisonsTab }) {
  return <Tabs label="Livraisons affichées" tabs={TABS} current={current} />;
}

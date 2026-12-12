import { TITRES } from "./titres";

/**
 * Les cinq pages du menu, dans l'ordre. Une seule liste pour les deux menus : celui de Shopify (à gauche sur un
 * ordinateur, déroulant en haut sur un téléphone) et la barre du bas de l'app, sur téléphone.
 */

export type MenuIcon = "delivery" | "plus-circle" | "receipt" | "inventory" | "person";

export interface MenuEntry {
  readonly href: string;
  readonly label: string;
  /** Un mot : cinq cases doivent tenir côte à côte sur un petit téléphone. */
  readonly shortLabel: string;
  readonly icon: MenuIcon;
  /** Pages rangées sous celle-ci : sa case reste allumée quand on y est. */
  readonly children: readonly string[];
}

export const MENU: readonly MenuEntry[] = [
  { href: "/app", label: TITRES.livraisons, shortLabel: "Livraisons", icon: "delivery", children: ["/app/commandes"] },
  { href: "/app/commande", label: TITRES.nouvelleCommande, shortLabel: "Commande", icon: "plus-circle", children: [] },
  { href: "/app/factures", label: TITRES.factures, shortLabel: "Factures", icon: "receipt", children: ["/app/reglages", "/app/abaninja"] },
  { href: "/app/stock", label: TITRES.vins, shortLabel: "Stock", icon: "inventory", children: ["/app/litres"] },
  { href: "/app/clients", label: TITRES.clients, shortLabel: "Clients", icon: "person", children: [] },
];

const HOME = "/app";

function isInside(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

/** La case du menu à allumer pour cette adresse, ou `null` (page hors menu). */
export function currentMenuHref(pathname: string): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const entry = MENU.find(({ href, children }) =>
    // « /app » est le début de toutes les adresses : il ne compte que tout seul.
    [...(href === HOME ? [] : [href]), ...children].some((base) => isInside(path, base)),
  );
  if (entry !== undefined) return entry.href;
  return path === HOME ? HOME : null;
}

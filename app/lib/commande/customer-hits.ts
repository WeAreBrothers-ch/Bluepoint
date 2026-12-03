import { phoneDisplay } from "../agenda/contact";
import type { DirectoryEntry } from "./customer-directory";
import type { CustomerGid, CustomerOption } from "./types";

/** Une ligne de résultat de la recherche de clients, qu'elle vienne du répertoire ou de la recherche de Shopify. */

export interface CustomerHit {
  readonly id: CustomerGid;
  /** L'entreprise d'un pro, sinon le nom de la personne. */
  readonly title: string;
  /** Ex. « Matt Pina · 078 972 48 33 · matt@exemple.ch · 1095 Lutry ». */
  readonly details: string;
  readonly isPro: boolean;
  /** Fiche complète déjà lue (recherche de Shopify) ; `null` : elle est lue au moment du choix. */
  readonly customer: CustomerOption | null;
}

function joinDetails(parts: readonly (string | null | undefined)[]): string {
  return parts.filter((part): part is string => part !== null && part !== undefined && part.trim() !== "").join(" · ");
}

function town(zip: string | null | undefined, city: string | null | undefined): string | null {
  const text = [zip, city].filter((part) => part !== null && part !== undefined && part.trim() !== "").join(" ");
  return text === "" ? null : text;
}

export function hitFromEntry(entry: DirectoryEntry): CustomerHit {
  const [phone] = entry.phones;
  return {
    id: entry.id,
    title: entry.title,
    details: joinDetails([
      entry.personName === entry.title ? null : entry.personName,
      entry.companies.find((company) => company !== entry.title),
      phone === undefined ? null : phoneDisplay(phone),
      entry.email === entry.title ? null : entry.email,
      town(entry.zip, entry.city),
    ]),
    isPro: entry.isPro,
    customer: null,
  };
}

function companyOf(customer: CustomerOption): string | null {
  return customer.b2b[0]?.companyName ?? customer.address?.company ?? null;
}

/** Nom à afficher d'un client choisi : son entreprise s'il est pro (Shopify ne connaît souvent que son e-mail), sinon son nom. */
export function customerTitle(customer: CustomerOption): string {
  return (customer.isPro ? companyOf(customer) : null) ?? customer.displayName;
}

export function hitFromOption(customer: CustomerOption): CustomerHit {
  const company = companyOf(customer);
  const title = customerTitle(customer);
  const person = customer.displayName === title || customer.displayName === customer.email ? null : customer.displayName;
  return {
    id: customer.id,
    title,
    details: joinDetails([
      person,
      company === title ? null : company,
      customer.phone === null ? null : phoneDisplay(customer.phone),
      customer.email === title ? null : customer.email,
      town(customer.address?.zip, customer.address?.city),
    ]),
    isPro: customer.isPro,
    customer,
  };
}

/** Les clients du répertoire d'abord, puis ceux que seule la recherche de Shopify a trouvés (répertoire incomplet). */
export function mergeHits(local: readonly DirectoryEntry[], server: readonly CustomerOption[]): CustomerHit[] {
  const known = new Set<string>(local.map((entry) => entry.id));
  return [...local.map(hitFromEntry), ...server.filter((customer) => !known.has(customer.id)).map(hitFromOption)];
}

import { PRO_CUSTOMER_TAGS } from "../agenda/mapping";
import { normalizePhoneE164 } from "../factures/phone";
import { parseGid } from "../shopify/ids";
import type { CustomerGid } from "./types";

/**
 * Répertoire des clients pour la commande : une ligne légère par client, lue en entier quand la recherche s'ouvre,
 * puis filtrée dans le navigateur à chaque lettre (voir customer-directory-search). La liste sans filtre de Shopify
 * est à jour tout de suite, contrairement à sa recherche : un client créé à l'instant y figure déjà.
 */

export interface DirectoryEntry {
  readonly id: CustomerGid;
  /** Ce qui s'affiche en gros : l'entreprise d'un pro, sinon le nom de la personne, sinon le nom Shopify (souvent l'e-mail). */
  readonly title: string;
  readonly personName: string | null;
  /** Entreprises B2B puis société de l'adresse, sans doublon. */
  readonly companies: readonly string[];
  readonly email: string | null;
  /** Numéros au format +41…, sans doublon. */
  readonly phones: readonly string[];
  readonly zip: string | null;
  readonly city: string | null;
  readonly isPro: boolean;
  readonly orders: number;
}

/** 100 clients par page : coût bien sous la limite de 1000 points par requête. */
export const DIRECTORY_PAGE_SIZE = 100;
/** Au-delà, le répertoire est incomplet et la recherche de Shopify prend le relais en plus. */
export const DIRECTORY_MAX_CUSTOMERS = 5000;

const DIRECTORY_FIELDS = `
      id displayName firstName lastName tags numberOfOrders
      defaultEmailAddress { emailAddress }
      defaultPhoneNumber { phoneNumber }
      defaultAddress { company zip city phone }`;

function directoryQuery(name: string, extraFields: string): string {
  return `
query ${name}($first: Int!, $after: String) {
  customers(first: $first, after: $after, sortKey: ID) {
    pageInfo { hasNextPage endCursor }
    nodes {${DIRECTORY_FIELDS}${extraFields}
    }
  }
}`;
}

export const CUSTOMER_DIRECTORY_QUERY = directoryQuery("RepertoireClients", "\n      companyContactProfiles { company { name } }");
/** Repli : une boutique sans accès au B2B peut refuser `companyContactProfiles`. */
export const CUSTOMER_DIRECTORY_QUERY_WITHOUT_B2B = directoryQuery("RepertoireClientsSansB2B", "");

export interface DirectoryNode {
  readonly id: string;
  readonly displayName: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly tags: readonly string[];
  /** Scalaire `UnsignedInt64` : un entier en texte. */
  readonly numberOfOrders: string;
  readonly defaultEmailAddress: { readonly emailAddress: string } | null;
  readonly defaultPhoneNumber: { readonly phoneNumber: string } | null;
  readonly defaultAddress: {
    readonly company: string | null;
    readonly zip: string | null;
    readonly city: string | null;
    readonly phone: string | null;
  } | null;
  readonly companyContactProfiles?: readonly { readonly company: { readonly name: string } }[] | null;
}

export interface CustomerDirectoryData {
  readonly customers: {
    readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
    readonly nodes: readonly DirectoryNode[];
  };
}

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function unique(values: readonly (string | null)[]): string[] {
  return [...new Set(values.filter((value): value is string => value !== null))];
}

function orderCount(raw: string): number {
  const count = Number.parseInt(raw, 10);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

/** `null` si l'identifiant du client est illisible. */
export function toDirectoryEntry(node: DirectoryNode): DirectoryEntry | null {
  const id = parseGid(node.id, "Customer");
  if (id === null) return null;
  const b2b = (node.companyContactProfiles ?? []).map((profile) => clean(profile.company.name));
  const companies = unique([...b2b, clean(node.defaultAddress?.company)]);
  const personName = clean([node.firstName, node.lastName].map((part) => part?.trim() ?? "").join(" "));
  const tags = node.tags.map((tag) => tag.trim().toLowerCase());
  const isPro = b2b.some((name) => name !== null) || tags.some((tag) => PRO_CUSTOMER_TAGS.includes(tag));
  const phones = unique([node.defaultPhoneNumber?.phoneNumber, node.defaultAddress?.phone].map((raw) => normalizePhoneE164(raw)));
  return {
    id,
    title: (isPro ? companies[0] : undefined) ?? personName ?? companies[0] ?? clean(node.displayName) ?? "Client sans nom",
    personName,
    companies,
    email: clean(node.defaultEmailAddress?.emailAddress)?.toLowerCase() ?? null,
    phones,
    zip: clean(node.defaultAddress?.zip),
    city: clean(node.defaultAddress?.city),
    isPro,
    orders: orderCount(node.numberOfOrders),
  };
}

export function toDirectoryEntries(nodes: readonly DirectoryNode[]): DirectoryEntry[] {
  return nodes.flatMap((node) => {
    const entry = toDirectoryEntry(node);
    return entry === null ? [] : [entry];
  });
}

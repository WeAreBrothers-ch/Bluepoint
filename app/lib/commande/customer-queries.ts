/**
 * Requêtes Admin GraphQL des clients de la commande par téléphone (recherche, fiche complète).
 * Vérifiées champ par champ sur le schéma Admin 2026-10. Lecture seule.
 */

export const CUSTOMER_SEARCH_LIMIT = 10;

export const CUSTOMER_FIELDS = `
      id
      displayName
      tags
      lastOrder {
        name
        createdAt
        lineItems(first: 20) { nodes { currentQuantity variant { id } } }
      }
      defaultEmailAddress { emailAddress }
      defaultPhoneNumber { phoneNumber }
      defaultAddress {
        firstName lastName company address1 address2 zip city provinceCode countryCodeV2 phone formatted
      }`;

const B2B_FIELDS = `
      companyContactProfiles {
        id
        company { id name }
        roleAssignments(first: 10) { nodes { companyLocation { id name } } }
      }`;

/** Avec les profils d'entreprise (B2B). Chaînes composées : sans marqueur #graphql pour la génération de types. */
export const CUSTOMER_SEARCH_QUERY = `
query RechercheClients($first: Int!, $query: String!) {
  customers(first: $first, query: $query) {
    nodes {${CUSTOMER_FIELDS}${B2B_FIELDS}
    }
  }
}`;

/** Repli sans B2B : une boutique sans accès au B2B peut refuser `companyContactProfiles`. */
export const CUSTOMER_SEARCH_QUERY_WITHOUT_B2B = `
query RechercheClientsSansB2B($first: Int!, $query: String!) {
  customers(first: $first, query: $query) {
    nodes {${CUSTOMER_FIELDS}
    }
  }
}`;

export interface CustomerAddressNode {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly company: string | null;
  readonly address1: string | null;
  readonly address2: string | null;
  readonly zip: string | null;
  readonly city: string | null;
  readonly provinceCode: string | null;
  readonly countryCodeV2: string | null;
  readonly phone: string | null;
  readonly formatted: readonly string[];
}

export interface CompanyContactNode {
  readonly id: string;
  readonly company: { readonly id: string; readonly name: string };
  readonly roleAssignments: {
    readonly nodes: readonly { readonly companyLocation: { readonly id: string; readonly name: string } }[];
  };
}

export interface LastOrderNode {
  readonly name: string;
  readonly createdAt: string;
  readonly lineItems: { readonly nodes: readonly { readonly currentQuantity: number; readonly variant: { readonly id: string } | null }[] };
}

export interface CustomerNode {
  readonly id: string;
  readonly displayName: string;
  readonly tags: readonly string[];
  readonly lastOrder: LastOrderNode | null;
  readonly defaultEmailAddress: { readonly emailAddress: string } | null;
  readonly defaultPhoneNumber: { readonly phoneNumber: string } | null;
  readonly defaultAddress: CustomerAddressNode | null;
  /** Vide sur une boutique sans B2B (ou absent si la boutique n'y a pas accès). */
  readonly companyContactProfiles?: readonly CompanyContactNode[] | null;
}

export interface CustomerSearchData {
  readonly customers: { readonly nodes: readonly CustomerNode[] };
}

/** Fiche complète d'un client choisi dans le répertoire (adresse, entreprises, dernière commande). */
export const CUSTOMER_BY_ID_QUERY = `
query FicheClientCommande($id: ID!) {
  customer(id: $id) {${CUSTOMER_FIELDS}${B2B_FIELDS}
  }
}`;

/** Repli sans B2B, comme pour la recherche. */
export const CUSTOMER_BY_ID_QUERY_WITHOUT_B2B = `
query FicheClientCommandeSansB2B($id: ID!) {
  customer(id: $id) {${CUSTOMER_FIELDS}
  }
}`;

export interface CustomerByIdData {
  readonly customer: CustomerNode | null;
}

/** Adresse par défaut relue au moment de créer la commande (on ne se fie pas au navigateur). */
export const CUSTOMER_ADDRESS_QUERY = `#graphql
query AdresseClient($id: ID!) {
  customer(id: $id) {
    id
    defaultAddress {
      firstName lastName company address1 address2 zip city provinceCode countryCodeV2 phone formatted
    }
  }
}`;

export interface CustomerAddressData {
  readonly customer: { readonly id: string; readonly defaultAddress: CustomerAddressNode | null } | null;
}

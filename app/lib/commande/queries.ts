/**
 * Requêtes Admin GraphQL de la commande par téléphone (vérifiées champ par champ
 * sur le schéma Admin 2026-10). Lecture seule.
 */

/** 100 variantes par page : environ 300 points de coût, bien sous la limite de 1000. */
export const CATALOG_PAGE_SIZE = 100;
export const CATALOG_MAX_VARIANTS = 500;

/** Valeur du filtre en minuscules : avec « product_status:ACTIVE », Shopify ne renvoie aucune variante. */
export const CATALOG_QUERY = `#graphql
query CatalogueTelephone($first: Int!, $after: String) {
  productVariants(first: $first, after: $after, query: "product_status:active", sortKey: FULL_TITLE) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      sku
      price
      inventoryQuantity
      inventoryItem { tracked }
      product {
        title
        hasOnlyDefaultVariant
        featuredMedia { preview { image { url altText } } }
      }
    }
  }
}`;

export interface VariantNode {
  readonly id: string;
  readonly title: string;
  readonly sku: string | null;
  /** Scalaire `Money` : décimal en texte, dans la devise de la boutique. */
  readonly price: string;
  readonly inventoryQuantity: number | null;
  readonly inventoryItem: { readonly tracked: boolean } | null;
  readonly product: {
    readonly title: string;
    readonly hasOnlyDefaultVariant: boolean;
    readonly featuredMedia: {
      readonly preview: { readonly image: { readonly url: string; readonly altText: string | null } | null } | null;
    } | null;
  };
}

export interface CatalogData {
  readonly productVariants: {
    readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
    readonly nodes: readonly VariantNode[];
  };
}

/** Tous les modèles : « net N jours » pour la facture, « à l'expédition » pour le paiement à la livraison. */
export const PAYMENT_TERMS_TEMPLATES_QUERY = `#graphql
query ModelesConditionsPaiement {
  paymentTermsTemplates { id name paymentTermsType dueInDays }
}`;

export interface PaymentTermsTemplatesData {
  readonly paymentTermsTemplates: readonly {
    readonly id: string;
    readonly name: string;
    readonly paymentTermsType: string;
    readonly dueInDays: number | null;
  }[];
}

/** État d'une provisoire : déjà terminée ? (reprise après une coupure entre deux étapes). */
export const DRAFT_ORDER_STATE_QUERY = `#graphql
query EtatCommandeProvisoire($id: ID!) {
  draftOrder(id: $id) { id status order { id name displayFinancialStatus } }
}`;

export interface DraftOrderStateData {
  readonly draftOrder: {
    readonly id: string;
    readonly status: string;
    readonly order: { readonly id: string; readonly name: string; readonly displayFinancialStatus: string | null } | null;
  } | null;
}

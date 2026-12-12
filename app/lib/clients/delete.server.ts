import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { logError, logInfo } from "../core/logger.server";
import { ShopifyUserErrors } from "../shopify/errors";
import { runAdminGraphql, runAdminMutation } from "../shopify/graphql.server";
import { plainShopifyRefusal } from "../shopify/plain-refusal";
import { PAS_ENCORE_ACTIVE } from "../titres";
import { eraseProRequestsOf } from "../pros/repository.server";
import { cannotDeleteMessage, companyCleanup, type CompanyProfile, type DeleteClientResult } from "./delete";

/**
 * Supprime un client sans commande, son entreprise pro si elle ne sert qu'à lui (`write_customers`), et les
 * demandes de compte pro (e-mail, téléphone, adresse) que l'app avait gardées.
 */

const CLIENT_QUERY = `#graphql
query ClientASupprimer($id: ID!) {
  customer(id: $id) {
    displayName
    numberOfOrders
    defaultEmailAddress { emailAddress }
    companyContactProfiles { id company { id ordersCount { count } contactsCount { count } } }
  }
}`;

const DELETE_COMPANY = `#graphql
mutation SupprimerEntreprise($id: ID!) { companyDelete(id: $id) { deletedCompanyId userErrors { field message } } }`;

const DELETE_CONTACT = `#graphql
mutation RetirerContact($id: ID!) { companyContactDelete(companyContactId: $id) { deletedCompanyContactId userErrors { field message } } }`;

const DELETE_CUSTOMER = `#graphql
mutation SupprimerClient($id: ID!) { customerDelete(input: { id: $id }) { deletedCustomerId userErrors { field message } } }`;

interface ClientData {
  readonly customer: {
    readonly displayName: string;
    readonly numberOfOrders: string;
    readonly defaultEmailAddress: { readonly emailAddress: string } | null;
    readonly companyContactProfiles: readonly {
      readonly id: string;
      readonly company: { readonly id: string; readonly ordersCount: { readonly count: number } | null; readonly contactsCount: { readonly count: number } | null };
    }[];
  } | null;
}

type Customer = NonNullable<ClientData["customer"]>;

type Payload = { readonly userErrors: readonly { readonly field: readonly string[] | null; readonly message: string }[] };

function refused(error: Error): DeleteClientResult {
  const plain = error instanceof ShopifyUserErrors ? plainShopifyRefusal(error.message) : null;
  const denied = /access denied|access scope/i.test(error.message);
  return { ok: false, intent: "supprimer", message: plain ?? (denied ? PAS_ENCORE_ACTIVE : "Le client n’a pas pu être supprimé. Réessayez dans un instant.") };
}

function notDeleted(message: string): DeleteClientResult {
  return { ok: false, intent: "supprimer", message };
}

/** Les entreprises du client ; null si Shopify ne dit pas combien de commandes ou de contacts elles ont. */
function companiesOf(customer: Customer): readonly CompanyProfile[] | null {
  const profiles: CompanyProfile[] = [];
  for (const { id, company } of customer.companyContactProfiles) {
    if (company.ordersCount === null || company.contactsCount === null) return null;
    profiles.push({ contactId: id, companyId: company.id, orders: company.ordersCount.count, contacts: company.contactsCount.count });
  }
  return profiles;
}

function removeCompany(admin: AdminApiContext, profile: CompanyProfile) {
  return companyCleanup(profile) === "entreprise"
    ? runAdminMutation(admin, DELETE_COMPANY, (data: { companyDelete: Payload | null }) => data.companyDelete, { id: profile.companyId })
    : runAdminMutation(admin, DELETE_CONTACT, (data: { companyContactDelete: Payload | null }) => data.companyContactDelete, { id: profile.contactId });
}

/** Avant le client lui-même : sans lui, plus moyen de réessayer depuis sa fiche. */
async function eraseRequests(shop: string, id: string, customer: Customer): Promise<boolean> {
  try {
    await eraseProRequestsOf(shop, { id, email: customer.defaultEmailAddress?.emailAddress ?? null });
    return true;
  } catch (error) {
    logError("Demandes pro du client non effacées", error, { customerId: id });
    return false;
  }
}

export async function handleDeleteClient(admin: AdminApiContext, shop: string, numericId: string): Promise<DeleteClientResult> {
  if (!/^\d{1,20}$/.test(numericId)) return notDeleted("Ça n’a pas marché. Rechargez la page, puis réessayez.");
  const id = `gid://shopify/Customer/${numericId}`;
  // Tout est relu juste avant : une commande arrivée entre-temps empêche la suppression.
  const read = await runAdminGraphql<ClientData>(admin, CLIENT_QUERY, { id });
  if (!read.ok) {
    logError("Client à supprimer illisible", read.error, { numericId });
    return notDeleted("Shopify ne répond pas pour le moment. Réessayez dans un instant : rien n’a été effacé.");
  }
  const customer = read.value.customer;
  if (customer === null) return notDeleted("Ce client n’existe plus.");
  const orders = Number(customer.numberOfOrders) || 0;
  if (orders > 0) return notDeleted(cannotDeleteMessage(orders));
  const companies = companiesOf(customer);
  if (companies === null) return notDeleted("Shopify n’a pas dit si l’entreprise de ce client a des commandes. Réessayez dans un instant : rien n’a été effacé.");

  for (const profile of companies) {
    const step = await removeCompany(admin, profile);
    if (!step.ok) {
      logError("Entreprise du client non supprimée", step.error, { numericId });
      return refused(step.error);
    }
  }
  if (!(await eraseRequests(shop, id, customer))) return notDeleted("La base de l’application ne répond pas : le client n’est pas encore effacé. Réessayez dans un instant.");

  const deleted = await runAdminMutation(admin, DELETE_CUSTOMER, (data: { customerDelete: Payload | null }) => data.customerDelete, { id });
  if (!deleted.ok) {
    logError("Client non supprimé", deleted.error, { numericId });
    return refused(deleted.error);
  }
  logInfo("Client supprimé", { numericId, companies: companies.length });
  return { ok: true, intent: "supprimer", name: customer.displayName };
}

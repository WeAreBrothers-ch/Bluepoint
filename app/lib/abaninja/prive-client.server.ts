import { z } from "zod";
import type { AbaNinjaLink, CardKind } from "../clients-abaninja/link";
import { normalizeName } from "../clients-abaninja/normalize";
import { logInfo } from "../core/logger.server";
import { failure, success, type Result } from "../core/result";
import type { CallOptions } from "./call-options";
import type { AbaNinjaConfig } from "./config.server";
import { AbaNinjaError } from "./errors";
import { abaNinjaRequest } from "./http.server";
import type { InvoiceReceiver } from "./receiver";

/**
 * Destinataire AbaNinja de la facture d'un particulier : sa propre fiche quand son client Shopify y est relié
 * (page « Clients AbaNinja »), sinon la fiche « Clients privés » (n° 1062) qui regroupe les particuliers.
 * Lecture seule : l'app ne crée jamais de fiche ici (jamais de doublon dans AbaNinja).
 */

const PAGE_SIZE = 100;
const MAX_PAGES = 20;
const PRIVATE_CUSTOMERS_NUMBER = "1062";
const PRIVATE_CUSTOMERS_NAME = "clients prives";
/** La fiche « Clients privés » change rarement : relue au plus une fois par heure et par instance. */
const CACHE_MS = 60 * 60 * 1000;

const LIST_PATHS: Readonly<Record<CardKind, string>> = { company: "companies", person: "persons" };

const cardSchema = z.looseObject({
  uuid: z.string(),
  customer_number: z.union([z.string(), z.number().transform(String)]).nullish(),
  name: z.string().nullish(),
  company_name: z.string().nullish(),
  addresses: z.array(z.looseObject({ uuid: z.string().nullish() })).nullish(),
});

const pageSchema = z.looseObject({
  data: z.array(z.unknown()),
  meta: z.looseObject({ last_page: z.coerce.number().int().positive().nullish().catch(null) }).nullish(),
});

type Card = z.infer<typeof cardSchema>;

export interface PrivateReceiver {
  readonly receiver: InvoiceReceiver;
  /** « Clients privés » ou « sa fiche AbaNinja », pour le journal et la fiche commande. */
  readonly label: string;
}

let cachedPrivateCustomers: { readonly value: PrivateReceiver; readonly at: number } | null = null;

/** Le n° 1062, ou à défaut le nom « Clients privés » (la liste des sociétés range le nom dans company_name). */
function isPrivateCustomers(card: Card): boolean {
  return card.customer_number === PRIVATE_CUSTOMERS_NUMBER || normalizeName(card.company_name ?? card.name) === PRIVATE_CUSTOMERS_NAME;
}

/** Parcourt les fiches d'un type jusqu'à trouver celle qui convient ; null si aucune. */
async function findCard(config: AbaNinjaConfig, kind: CardKind, wanted: (card: Card) => boolean, options: CallOptions): Promise<Result<Card | null, AbaNinjaError>> {
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await abaNinjaRequest({
      ...options,
      config,
      method: "GET",
      path: ["accounts", { uuid: config.accountUuid }, "addresses", "v2", LIST_PATHS[kind]],
      query: { page, limit: PAGE_SIZE },
      schema: pageSchema,
    });
    if (!result.ok) return result;
    for (const item of result.value.data) {
      const card = cardSchema.safeParse(item);
      if (card.success && wanted(card.data)) return success(card.data);
    }
    const lastPage = result.value.meta?.last_page ?? null;
    if (lastPage === null ? result.value.data.length === 0 : page >= lastPage) return success(null);
  }
  return success(null);
}

/** Adresse postale (première) + fiche : le destinataire qu'AbaNinja attend. */
function receiverOf(kind: CardKind, card: Card, label: string): Result<PrivateReceiver, AbaNinjaError> {
  const addressUuid = card.addresses?.find((address) => typeof address.uuid === "string")?.uuid;
  if (addressUuid === undefined || addressUuid === null) {
    return failure(new AbaNinjaError("reponse_invalide", { message: `La fiche AbaNinja ${label} n’a pas d’adresse : ajoutez-en une dans AbaNinja.` }));
  }
  const receiver = kind === "company" ? { addressUuid, companyUuid: card.uuid } : { addressUuid, personUuid: card.uuid };
  return success({ receiver, label });
}

async function privateCustomers(config: AbaNinjaConfig, options: CallOptions, now: number): Promise<Result<PrivateReceiver, AbaNinjaError>> {
  if (cachedPrivateCustomers !== null && now - cachedPrivateCustomers.at < CACHE_MS) return success(cachedPrivateCustomers.value);
  let kind: CardKind = "company";
  let found = await findCard(config, kind, isPrivateCustomers, options);
  if (found.ok && found.value === null) {
    kind = "person";
    found = await findCard(config, kind, isPrivateCustomers, options);
  }
  if (!found.ok) return found;
  if (found.value === null) {
    return failure(new AbaNinjaError("reponse_invalide", { message: "La fiche « Clients privés » (n° 1062) est introuvable dans AbaNinja." }));
  }
  const receiver = receiverOf(kind, found.value, "« Clients privés »");
  if (receiver.ok) cachedPrivateCustomers = { value: receiver.value, at: now };
  return receiver;
}

/** La fiche reliée à un client, relue dans AbaNinja ; null si elle n'y est plus. */
export async function linkedReceiver(config: AbaNinjaConfig, link: AbaNinjaLink, options: CallOptions = {}): Promise<Result<PrivateReceiver | null, AbaNinjaError>> {
  const own = await findCard(config, link.kind, (card) => card.uuid.toLowerCase() === link.uuid.toLowerCase(), options);
  if (!own.ok) return own;
  return own.value === null ? success(null) : receiverOf(link.kind, own.value, "du client");
}

/** Sa fiche s'il est relié et qu'elle existe encore ; sinon « Clients privés ». */
export async function privateReceiver(
  config: AbaNinjaConfig,
  link: AbaNinjaLink | null,
  options: CallOptions = {},
  now: number = Date.now(),
): Promise<Result<PrivateReceiver, AbaNinjaError>> {
  if (link !== null) {
    const own = await linkedReceiver(config, link, options);
    if (!own.ok) return own;
    if (own.value !== null) return success(own.value);
    logInfo("Facture d’un particulier : sa fiche AbaNinja n’existe plus, « Clients privés » à la place", { fiche: link.number ?? null });
  }
  return privateCustomers(config, options, now);
}

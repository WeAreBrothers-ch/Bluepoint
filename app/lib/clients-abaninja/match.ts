import { isPrivateCustomersCard, isTestCard, type AbaNinjaCard } from "./cards";
import type { CardKind } from "./link";
import { namesMatch } from "./normalize";
import type { ShopifyClient, ShopifySide } from "./shopify-client";

/**
 * Range chaque fiche AbaNinja : déjà reliée, ignorée (à la main, ou d'office : « Clients privés », clients d'essai de l'app
 * et fiches archivées), même e-mail (un seul client possible), à vérifier (nom ou téléphone proche, ou e-mail partagé),
 * ou absente de la boutique. Logique pure, sans écriture.
 */

export type MatchReason = "email" | "nom" | "telephone";

/** Pourquoi une fiche est mise de côté d'office (sans bouton « Remettre ») ; null si elle l'a été à la main. */
export type AutoReason = "prives" | "essai" | "archivee";

export interface Candidate {
  readonly client: ShopifyClient;
  readonly reasons: readonly MatchReason[];
}

export type CardStatus =
  | { readonly kind: "relie"; readonly card: AbaNinjaCard; readonly client: ShopifyClient }
  | { readonly kind: "ignore"; readonly card: AbaNinjaCard; readonly autoReason: AutoReason | null }
  | { readonly kind: "meme_email"; readonly card: AbaNinjaCard; readonly candidate: Candidate }
  | { readonly kind: "a_verifier"; readonly card: AbaNinjaCard; readonly candidates: readonly Candidate[] }
  | {
      readonly kind: "absent";
      readonly card: AbaNinjaCard;
      /** E-mail à donner au nouveau client (le premier libre) ; null : il est créé sans e-mail. */
      readonly email: string | null;
      /** Client qui porte déjà l'e-mail de la fiche, quand aucun n'est libre. */
      readonly blockedBy: string | null;
      /** Téléphone à donner au client ; null s'il manque, appartient déjà à un client ou figure sur une autre fiche (Shopify le veut unique). */
      readonly phone: string | null;
      /** Pas d'e-mail utilisable parce que d'autres fiches le portent aussi (souvent celui du patron, mis en attendant). */
      readonly sharedEmail: boolean;
    };

const MAX_CANDIDATES = 3;

export function autoIgnoreReason(card: AbaNinjaCard): AutoReason | null {
  if (isPrivateCustomersCard(card)) return "prives";
  if (isTestCard(card)) return "essai";
  return card.archived ? "archivee" : null;
}

function isTaken(client: ShopifyClient): boolean {
  return client.link !== null || client.companyLink !== null;
}

function isEligible(card: AbaNinjaCard, client: ShopifyClient): boolean {
  return !isTaken(client) && !client.refused.includes(card.uuid);
}

function cardNames(card: AbaNinjaCard): string[] {
  const contact = [card.firstName, card.lastName].filter(Boolean).join(" ");
  return contact === "" || card.kind === "person" ? [card.name] : [card.name, contact];
}

function reasonsFor(card: AbaNinjaCard, client: ShopifyClient): MatchReason[] {
  const reasons: MatchReason[] = [];
  if (client.email !== null && card.emails.includes(client.email)) reasons.push("email");
  if (cardNames(card).some((name) => client.names.some((other) => namesMatch(name, other)))) reasons.push("nom");
  if (card.phone !== null && client.phone === card.phone) reasons.push("telephone");
  return reasons;
}

function candidatesFor(card: AbaNinjaCard, clients: readonly ShopifyClient[]): Candidate[] {
  return clients
    .filter((client) => isEligible(card, client))
    .map((client) => ({ client, reasons: reasonsFor(card, client) }))
    .filter((candidate) => candidate.reasons.length > 0);
}

function ranked(candidates: readonly Candidate[]): Candidate[] {
  return [...candidates].sort((a, b) => b.reasons.length - a.reasons.length).slice(0, MAX_CANDIDATES);
}

const emailKey = (kind: CardKind, email: string): string => `${kind} ${email}`;

function countsOf(values: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

function repeated(values: readonly string[]): Set<string> {
  return new Set([...countsOf(values)].filter(([, count]) => count > 1).map(([value]) => value));
}

/** Ce que Shopify ne donne qu'à un seul client et que plusieurs fiches portent : aucune de ces fiches ne le prend. */
interface SharedValues {
  /** Clés `type e-mail` (voir emailKey). */
  readonly emails: ReadonlySet<string>;
  readonly phones: ReadonlySet<string>;
}

/**
 * Un e-mail porté par plusieurs fiches du même type ne désigne aucun client précis. Celui d'une personne qui est aussi
 * sur une société reste à la société (la personne est souvent son contact) : la personne est créée sans lui.
 */
function sharedValues(cards: readonly AbaNinjaCard[]): SharedValues {
  const emails = repeated(cards.flatMap((card) => card.emails.map((email) => emailKey(card.kind, email))));
  for (const card of cards) {
    if (card.kind === "company") for (const email of card.emails) emails.add(emailKey("person", email));
  }
  const phones = repeated(cards.flatMap((card) => (card.phone === null ? [] : [card.phone])));
  return { emails, phones };
}

function absent(card: AbaNinjaCard, clients: readonly ShopifyClient[], shared: SharedValues): CardStatus {
  const used = new Set(clients.map((client) => client.email).filter((email): email is string => email !== null));
  const isShared = (candidate: string) => shared.emails.has(emailKey(card.kind, candidate));
  const email = card.emails.find((candidate) => !used.has(candidate) && !isShared(candidate)) ?? null;
  const holder = email === null ? clients.find((client) => client.email !== null && card.emails.includes(client.email)) : undefined;
  const sharedEmail = email === null && holder === undefined && card.emails.some(isShared);
  const phone = card.phone;
  const phoneTaken = phone !== null && (shared.phones.has(phone) || clients.some((client) => client.phone === phone));
  return { kind: "absent", card, email, blockedBy: holder?.displayName ?? null, phone: phoneTaken ? null : phone, sharedEmail };
}

/** Clients Shopify qui sont le seul « même e-mail » de plus d'une fiche : à vérifier, jamais reliés d'un clic. */
function contestedClients(cards: readonly AbaNinjaCard[], clients: readonly ShopifyClient[]): Set<string> {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const hits = candidatesFor(card, clients).filter((candidate) => candidate.reasons.includes("email"));
    const only = hits.length === 1 ? hits[0] : undefined;
    if (only !== undefined) counts.set(only.client.customerId, (counts.get(only.client.customerId) ?? 0) + 1);
  }
  return new Set([...counts].filter(([, count]) => count > 1).map(([id]) => id));
}

export function compareCards(cards: readonly AbaNinjaCard[], side: ShopifySide): CardStatus[] {
  const owners = new Map<string, ShopifyClient>();
  for (const client of side.clients) {
    for (const link of [client.link, client.companyLink]) {
      if (link !== null && !owners.has(link.uuid)) owners.set(link.uuid, client);
    }
  }
  const ignored = new Set(side.ignored);
  const contested = contestedClients(cards, side.clients);
  // Une fiche jamais reprise (mise de côté, archivée, d'essai, « Clients privés ») ne bloque pas l'e-mail ni le téléphone d'une autre.
  const shared = sharedValues(cards.filter((card) => !ignored.has(card.uuid) && autoIgnoreReason(card) === null));
  return cards.map((card): CardStatus => {
    const owner = owners.get(card.uuid);
    if (owner !== undefined) return { kind: "relie", card, client: owner };
    const autoReason = autoIgnoreReason(card);
    if (autoReason !== null) return { kind: "ignore", card, autoReason };
    if (ignored.has(card.uuid)) return { kind: "ignore", card, autoReason: null };
    const candidates = candidatesFor(card, side.clients);
    const byEmail = candidates.filter((candidate) => candidate.reasons.includes("email"));
    const sole = byEmail.length === 1 ? byEmail[0] : undefined;
    if (sole !== undefined && !contested.has(sole.client.customerId)) return { kind: "meme_email", card, candidate: sole };
    const toCheck = byEmail.length > 0 ? byEmail : candidates;
    return toCheck.length > 0 ? { kind: "a_verifier", card, candidates: ranked(toCheck) } : absent(card, side.clients, shared);
  });
}

export function findStatus(statuses: readonly CardStatus[], uuid: string): CardStatus | undefined {
  return statuses.find((status) => status.card.uuid === uuid);
}

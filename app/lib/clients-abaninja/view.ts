import type { CardsListing } from "./abaninja-read.server";
import type { AbaNinjaCard } from "./cards";
import type { AutoReason, Candidate, CardStatus, MatchReason } from "./match";
import type { ShopifyClient, ShopifySide } from "./shopify-client";

export type { AutoReason } from "./match";

/** Ce que la page « Clients AbaNinja » affiche, en données simples (envoyées telles quelles au navigateur). */

export type GroupKey = CardStatus["kind"];

export interface CardView {
  readonly uuid: string;
  readonly name: string;
  readonly number: string | null;
  readonly isCompany: boolean;
  readonly kindLabel: "Société" | "Personne";
  readonly email: string | null;
  /** « 1095 Lutry ». */
  readonly place: string | null;
  readonly tags: readonly string[];
}

export interface ClientView {
  readonly customerId: string;
  readonly name: string;
  readonly email: string | null;
  readonly place: string | null;
  readonly isPro: boolean;
  /** « même e-mail », « même nom », « même téléphone ». */
  readonly reasons: readonly string[];
}

export interface LinkedRow {
  readonly card: CardView;
  readonly client: ClientView;
  /** Société reliée dont le compte pro n'est pas fini (étiquette ou rôle manquant) : bouton « Terminer ». */
  readonly toFinish: boolean;
}
export interface CandidatesRow {
  readonly card: CardView;
  readonly candidates: readonly ClientView[];
}
export interface AbsentRow {
  readonly card: CardView;
  /** Ce que « Créer » fera : avec ou sans e-mail, et pourquoi sans. */
  readonly note: string;
}

export interface IgnoredRow {
  readonly card: CardView;
  readonly autoReason: AutoReason | null;
}

export interface ComparisonView {
  readonly counts: Readonly<Record<GroupKey, number>>;
  readonly groups: {
    readonly meme_email: readonly CandidatesRow[];
    readonly a_verifier: readonly CandidatesRow[];
    readonly absent: readonly AbsentRow[];
    readonly relie: readonly LinkedRow[];
    readonly ignore: readonly IgnoredRow[];
  };
  /** Fiches AbaNinja illisibles, laissées de côté. */
  readonly skipped: number;
  readonly truncated: boolean;
}

const REASON_WORDS: Readonly<Record<MatchReason, string>> = { email: "même e-mail", nom: "même nom", telephone: "même téléphone" };

type AbsentStatus = Extract<CardStatus, { kind: "absent" }>;

/** Pourquoi la fiche n'apporte pas d'e-mail à son client. */
function noEmailCause(status: AbsentStatus): string {
  if (status.sharedEmail) return "Son e-mail est aussi sur d’autres fiches d’AbaNinja";
  return status.blockedBy === null ? "Pas d’e-mail dans AbaNinja" : `Son e-mail est déjà celui de ${status.blockedBy} dans la boutique`;
}

/** « Pas d’e-mail dans AbaNinja : sera créé en client pro, sans e-mail. … » */
export function noEmailSentence(status: AbsentStatus): string {
  const as = status.card.kind === "company" ? "en client pro, sans e-mail" : "sans e-mail";
  return `${noEmailCause(status)}\u202F: sera créé ${as}. Il pourra se connecter à la boutique quand son e-mail sera ajouté dans Shopify.`;
}

/** `email` : celui qui servira (pour une fiche à créer, le premier e-mail libre). */
function cardView(card: AbaNinjaCard, email: string | null = card.emails[0] ?? null): CardView {
  const company = card.kind === "company";
  return {
    uuid: card.uuid,
    name: card.name,
    number: card.number,
    isCompany: company,
    kindLabel: company ? "Société" : "Personne",
    email,
    place: card.address === null ? null : `${card.address.zip} ${card.address.city}`,
    tags: card.tags,
  };
}

function clientView(client: ShopifyClient, reasons: readonly MatchReason[] = []): ClientView {
  return {
    customerId: client.customerId,
    name: client.displayName,
    email: client.email,
    place: client.town,
    isPro: client.isPro,
    reasons: reasons.map((reason) => REASON_WORDS[reason]),
  };
}

const candidateView = (candidate: Candidate): ClientView => clientView(candidate.client, candidate.reasons);

const NO_EMAIL_SENT = "Aucun e-mail ne lui sera envoyé.";

function personNote(status: AbsentStatus): string {
  const taken = [status.card.address === null ? null : "son adresse", status.phone === null ? null : "son téléphone"].filter(
    (part): part is string => part !== null,
  );
  return taken.length === 0 ? `Sera créé dans la boutique. ${NO_EMAIL_SENT}` : `Sera créé avec ${taken.join(" et ")} d’AbaNinja. ${NO_EMAIL_SENT}`;
}

function absentRow(status: AbsentStatus): AbsentRow {
  if (status.email === null) return { card: cardView(status.card, null), note: noEmailSentence(status) };
  const note = status.card.kind === "company" ? `Sera créé en client pro. ${NO_EMAIL_SENT}` : personNote(status);
  return { card: cardView(status.card, status.email), note };
}

export function toComparisonView(statuses: readonly CardStatus[], side: ShopifySide, listing: CardsListing): ComparisonView {
  const groups = {
    meme_email: [] as CandidatesRow[],
    a_verifier: [] as CandidatesRow[],
    absent: [] as AbsentRow[],
    relie: [] as LinkedRow[],
    ignore: [] as IgnoredRow[],
  };
  for (const status of statuses) {
    if (status.kind === "relie") {
      const toFinish = status.card.kind === "company" && !status.client.proReady;
      groups.relie.push({ card: cardView(status.card), client: clientView(status.client), toFinish });
    }
    else if (status.kind === "ignore") groups.ignore.push({ card: cardView(status.card), autoReason: status.autoReason });
    else if (status.kind === "absent") groups.absent.push(absentRow(status));
    else if (status.kind === "meme_email") groups.meme_email.push({ card: cardView(status.card), candidates: [candidateView(status.candidate)] });
    else groups.a_verifier.push({ card: cardView(status.card), candidates: status.candidates.map(candidateView) });
  }
  return {
    counts: {
      meme_email: groups.meme_email.length,
      a_verifier: groups.a_verifier.length,
      absent: groups.absent.length,
      relie: groups.relie.length,
      ignore: groups.ignore.length,
    },
    groups,
    skipped: listing.skipped,
    truncated: listing.truncated || side.truncated,
  };
}

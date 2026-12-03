import { logError } from "../core/logger.server";

/**
 * Lots « Relier les N » et « Créer les N » : 15 fiches au plus, 45 s au plus par envoi, puis on dit ce qui reste.
 * Tant qu'un lot avance et qu'il en reste, la page envoie la suite toute seule (voir `BatchProgress`).
 */

export const BATCH_MAX_ITEMS = 15;
export const BATCH_BUDGET_MS = 45_000;

export interface Outcome {
  readonly ok: boolean;
  readonly message: string;
}

const UNEXPECTED = "Ça n’a pas marché. Rechargez la page, puis réessayez.";

export interface BatchReport {
  readonly done: number;
  readonly failures: readonly { readonly name: string; readonly message: string }[];
  readonly remaining: number;
}

/** Où en est un lot enchaîné, envoyé à la page avec le message. */
export interface BatchProgress {
  /** Fiches faites depuis le premier envoi, celui-ci compris. */
  readonly done: number;
  /** Fiches pas encore essayées. */
  readonly remaining: number;
  /** Cet envoi a avancé et il en reste : la page envoie la suite. Un lot qui n'avance plus s'arrête (pas de boucle sur des refus). */
  readonly continues: boolean;
}

export function batchProgress(report: BatchReport, doneBefore: number): BatchProgress {
  return { done: doneBefore + report.done, remaining: report.remaining, continues: report.done > 0 && report.remaining > 0 };
}

/** Une fiche qui lève une exception compte comme un échec : les autres continuent et le compte rendu reste juste. */
async function runOne<TItem>(run: (item: TItem) => Promise<Outcome>, item: TItem): Promise<Outcome> {
  try {
    return await run(item);
  } catch (error) {
    if (error instanceof Response) throw error;
    logError("Clients AbaNinja : fiche d'un lot impossible", error);
    return { ok: false, message: UNEXPECTED };
  }
}

export async function runBatch<TItem>(
  items: readonly TItem[],
  nameOf: (item: TItem) => string,
  run: (item: TItem) => Promise<Outcome>,
  now: () => number = Date.now,
): Promise<BatchReport> {
  const startedAt = now();
  let done = 0;
  const failures: { name: string; message: string }[] = [];
  let index = 0;
  for (; index < items.length && index < BATCH_MAX_ITEMS && now() - startedAt < BATCH_BUDGET_MS; index += 1) {
    const item = items[index] as TItem;
    const outcome = await runOne(run, item);
    if (outcome.ok) done += 1;
    else failures.push({ name: nameOf(item), message: outcome.message });
  }
  return { done, failures, remaining: items.length - index };
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count > 1 ? many : one}`;
}

/**
 * « 42 fiches créées. 1 n’a pas marché (Hôtel du Parc : …). Encore 30 : la suite part toute seule, laissez la page ouverte. »
 * Le nombre de fiches faites compte les envois précédents du même lot.
 */
export function batchMessage(report: BatchReport, verb: "reliée" | "créée", doneBefore = 0): string {
  const progress = batchProgress(report, doneBefore);
  const parts = [`${plural(progress.done, "fiche", "fiches")} ${verb}${progress.done > 1 ? "s" : ""}.`];
  const first = report.failures[0];
  if (first !== undefined) {
    const count = report.failures.length;
    parts.push(`${count} ${count > 1 ? "n’ont" : "n’a"} pas marché (${first.name}\u202F: ${first.message}).`);
  }
  if (progress.continues) parts.push(`Encore ${report.remaining}\u202F: la suite part toute seule, laissez la page ouverte.`);
  else if (report.remaining > 0) parts.push(`Encore ${report.remaining}\u202F: touchez à nouveau le bouton.`);
  return parts.join(" ");
}

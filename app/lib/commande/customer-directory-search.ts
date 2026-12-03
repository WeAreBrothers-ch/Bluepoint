import type { DirectoryEntry } from "./customer-directory";
import { MIN_SEARCH_LENGTH } from "./customers";
import { foldText, nearPrefix, phoneDigitForms, typedPhoneDigits, wordsOf } from "./search-text";

/**
 * Recherche dans le répertoire des clients, à chaque lettre tapée. Chaque mot doit se retrouver quelque part
 * (entreprise, nom, e-mail, localité, NPA), dans n'importe quel ordre et au début d'un mot ; un numéro se cherche
 * sous toutes ses écritures (« 021 312 20 92 », « +41 21… », la fin seulement). Sans résultat exact, les noms
 * proches sont proposés (une ou deux fautes de frappe).
 */

interface IndexedField {
  readonly words: readonly string[];
  /** Le champ sans espaces : « loiseau » trouve « L'Oiseau moqueur ». */
  readonly compact: string;
  readonly weight: number;
}

export interface IndexedEntry {
  readonly entry: DirectoryEntry;
  readonly fields: readonly IndexedField[];
  readonly phoneDigits: readonly string[];
  readonly zip: string;
  readonly foldedNames: readonly string[];
}

export interface DirectorySearch {
  readonly hits: readonly DirectoryEntry[];
  /** Nombre total de clients trouvés (les premiers seulement sont dans `hits`). */
  readonly total: number;
  /** Rien d'exact : ce sont des noms proches. */
  readonly approximate: boolean;
}

type ParsedQuery =
  | { readonly kind: "phone"; readonly digits: string }
  | { readonly kind: "words"; readonly tokens: readonly string[]; readonly folded: string };

interface Scored {
  readonly item: IndexedEntry;
  readonly score: number;
}

const NAME_WEIGHT = 3;
const OTHER_WEIGHT = 1;
const EXACT = 6;
const PREFIX = 4;
const INSIDE = 2;
const NEAR = 1;
const PHONE_START = 40;
const PHONE_INSIDE = 30;
const ZIP_START = 20;
const NAME_START_BONUS = 10;
const MIN_INSIDE_LENGTH = 3;
const MIN_PHONE_DIGITS = 3;
/** Mots qui ne disent rien du client : ignorés s'il y en a d'autres (« restaurant le lac » trouve « Restaurant du Lac »). */
const FILLER_WORDS: ReadonlySet<string> = new Set(["a", "au", "aux", "d", "de", "des", "du", "et", "l", "la", "le", "les", "chez"]);
const COLLATOR = new Intl.Collator("fr", { sensitivity: "base" });

function fieldOf(texts: readonly (string | null)[], weight: number): IndexedField {
  const words = texts.flatMap((text) => (text === null ? [] : wordsOf(foldText(text))));
  return { words, compact: words.join(""), weight };
}

export function indexDirectory(entries: readonly DirectoryEntry[]): IndexedEntry[] {
  return entries.map((entry) => {
    const names = [entry.title, entry.personName, ...entry.companies];
    return {
      entry,
      fields: [fieldOf(names, NAME_WEIGHT), fieldOf([entry.email], OTHER_WEIGHT), fieldOf([entry.city], OTHER_WEIGHT)],
      phoneDigits: entry.phones.flatMap(phoneDigitForms),
      zip: entry.zip?.replace(/\s/g, "") ?? "",
      foldedNames: names.flatMap((name) => (name === null ? [] : [foldText(name)])),
    };
  });
}

function parseQuery(raw: string): ParsedQuery | null {
  const folded = foldText(raw);
  if (folded.replace(/ /g, "").length < MIN_SEARCH_LENGTH) return null;
  const digits = typedPhoneDigits(raw);
  if (!/[a-z]/.test(folded) && digits.length >= MIN_PHONE_DIGITS) return { kind: "phone", digits };
  const all = wordsOf(folded);
  const meaningful = all.filter((word) => !FILLER_WORDS.has(word));
  return { kind: "words", tokens: meaningful.length > 0 ? meaningful : all, folded };
}

function phoneScore(item: IndexedEntry, digits: string): number {
  if (item.phoneDigits.some((phone) => phone.startsWith(digits))) return PHONE_START;
  if (item.phoneDigits.some((phone) => phone.includes(digits))) return PHONE_INSIDE;
  return item.zip.startsWith(digits) ? ZIP_START : 0;
}

function fieldScore(field: IndexedField, token: string, near: boolean): number {
  let best = 0;
  for (const word of field.words) {
    if (word === token) return EXACT * field.weight;
    if (word.startsWith(token)) best = Math.max(best, PREFIX);
    else if (best < INSIDE && token.length >= MIN_INSIDE_LENGTH && word.includes(token)) best = INSIDE;
    else if (best < NEAR && near && nearPrefix(token, word)) best = NEAR;
  }
  if (best < INSIDE && token.length >= MIN_INSIDE_LENGTH && field.compact.includes(token)) best = INSIDE;
  return best * field.weight;
}

function tokenScore(item: IndexedEntry, token: string, near: boolean): number {
  const inFields = Math.max(...item.fields.map((field) => fieldScore(field, token, near)));
  const isNumber = /^\d+$/.test(token);
  const inPhone = isNumber && token.length >= MIN_PHONE_DIGITS && item.phoneDigits.some((phone) => phone.includes(token)) ? PREFIX : 0;
  const inZip = isNumber && item.zip.startsWith(token) ? PREFIX * NAME_WEIGHT : 0;
  return Math.max(inFields, inPhone, inZip);
}

function wordsScore(item: IndexedEntry, query: Extract<ParsedQuery, { kind: "words" }>, near: boolean): number {
  let total = 0;
  for (const token of query.tokens) {
    const score = tokenScore(item, token, near);
    if (score === 0) return 0;
    total += score;
  }
  return item.foldedNames.some((name) => name.startsWith(query.folded)) ? total + NAME_START_BONUS : total;
}

function scoreAll(index: readonly IndexedEntry[], query: ParsedQuery, near: boolean): Scored[] {
  return index.flatMap((item) => {
    const score = query.kind === "phone" ? phoneScore(item, query.digits) : wordsScore(item, query, near);
    return score > 0 ? [{ item, score }] : [];
  });
}

/** Meilleur score d'abord, puis les clients qui commandent le plus, puis l'ordre alphabétique. */
function byRelevance(a: Scored, b: Scored): number {
  return b.score - a.score || b.item.entry.orders - a.item.entry.orders || COLLATOR.compare(a.item.entry.title, b.item.entry.title);
}

/** `null` tant que la saisie est trop courte. */
export function searchDirectory(index: readonly IndexedEntry[], raw: string, limit: number): DirectorySearch | null {
  const query = parseQuery(raw);
  if (query === null) return null;
  let scored = scoreAll(index, query, false);
  const approximate = scored.length === 0 && query.kind === "words";
  if (approximate) scored = scoreAll(index, query, true);
  scored.sort(byRelevance);
  return { hits: scored.slice(0, limit).map(({ item }) => item.entry), total: scored.length, approximate: approximate && scored.length > 0 };
}

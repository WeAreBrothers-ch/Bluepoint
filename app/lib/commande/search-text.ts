/**
 * Outils de comparaison de texte pour la recherche de clients : sans majuscules, accents ni ponctuation,
 * et une distance de frappe pour retrouver « Gambaa » ou « Stefane » quand rien d'exact ne sort.
 */

const COMBINING_MARKS = /[̀-ͯ]/g;
const LIGATURES: Readonly<Record<string, string>> = { "œ": "oe", "æ": "ae", "ß": "ss" };

/** « L'Épis Taff' Bistrot Sàrl » → « l epis taff bistrot sarl ». */
export function foldText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(COMBINING_MARKS, "")
    .toLowerCase()
    .replace(/[œæß]/g, (letter) => LIGATURES[letter] ?? letter)
    .replace(/&/g, " et ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function wordsOf(folded: string): string[] {
  return folded === "" ? [] : folded.split(" ");
}

/**
 * Distance de frappe (lettres en trop, en moins, remplacées ou inversées), arrêtée dès qu'elle dépasse `max` :
 * renvoie alors `max + 1`.
 */
export function typoDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let beforePrevious: number[] = [];
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let value = Math.min((previous[j] ?? 0) + 1, (current[j - 1] ?? 0) + 1, (previous[j - 1] ?? 0) + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) value = Math.min(value, (beforePrevious[j - 2] ?? 0) + 1);
      current.push(value);
      rowMin = Math.min(rowMin, value);
    }
    if (rowMin > max) return max + 1;
    beforePrevious = previous;
    previous = current;
  }
  return Math.min(previous[b.length] ?? max + 1, max + 1);
}

/** Fautes tolérées selon la longueur du mot tapé : aucune sous 4 lettres, une jusqu'à 6, deux au-delà. */
export function allowedTypos(token: string): number {
  if (token.length < 4) return 0;
  return token.length < 7 ? 1 : 2;
}

/** Le mot tapé ressemble-t-il au début de ce mot (« restaurnt » → « restaurant », « vintaje » → « vintagewinebar ») ? */
export function nearPrefix(token: string, word: string): boolean {
  const max = allowedTypos(token);
  if (max === 0) return false;
  for (let length = Math.max(1, token.length - max); length <= Math.min(word.length, token.length + max); length += 1) {
    if (typoDistance(token, word.slice(0, length), max) <= max) return true;
  }
  return false;
}

/** Chiffres d'un numéro +41… sous ses deux écritures : « 41213122092 » et « 0213122092 ». */
export function phoneDigitForms(phoneE164: string): string[] {
  const digits = phoneE164.replace(/\D/g, "");
  return digits.startsWith("41") ? [digits, `0${digits.slice(2)}`] : [digits];
}

/** Chiffres tapés pour un numéro : « 0041 21… » est ramené à « 4121… ». */
export function typedPhoneDigits(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.startsWith("00") ? digits.slice(2) : digits;
}

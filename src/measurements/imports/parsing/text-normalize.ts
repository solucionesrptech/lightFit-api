/**
 * Normaliza texto para matching: lowercase, sin acentos, espacios colapsados.
 */
export function normalizeText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function containsNormalizedPhrase(
  haystackNormalized: string,
  phraseNormalized: string,
): boolean {
  if (!phraseNormalized) {
    return false;
  }
  return haystackNormalized.includes(phraseNormalized);
}

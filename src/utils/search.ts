/**
 * Common Latin diacritics folded to their base letters.
 *
 * Hand-written rather than using `String.prototype.normalize('NFD')`, whose
 * presence and correctness depend on the JS engine's Unicode build. This table
 * covers the accents that actually show up in music metadata, and adding more is
 * a one-line change.
 */
const FOLD_MAP: Record<string, string> = {
  à: 'a', á: 'a', â: 'a', ã: 'a', ä: 'a', å: 'a', ā: 'a', ă: 'a', ą: 'a',
  ç: 'c', ć: 'c', č: 'c', ĉ: 'c',
  ď: 'd', đ: 'd',
  è: 'e', é: 'e', ê: 'e', ë: 'e', ē: 'e', ĕ: 'e', ė: 'e', ę: 'e', ě: 'e',
  ĝ: 'g', ğ: 'g', ģ: 'g',
  ĥ: 'h',
  ì: 'i', í: 'i', î: 'i', ï: 'i', ĩ: 'i', ī: 'i', į: 'i', ı: 'i',
  ĵ: 'j',
  ķ: 'k',
  ĺ: 'l', ļ: 'l', ľ: 'l', ł: 'l',
  ñ: 'n', ń: 'n', ņ: 'n', ň: 'n',
  ò: 'o', ó: 'o', ô: 'o', õ: 'o', ö: 'o', ø: 'o', ō: 'o', ŏ: 'o', ő: 'o',
  ŕ: 'r', ŗ: 'r', ř: 'r',
  ś: 's', ŝ: 's', ş: 's', š: 's', ș: 's',
  ţ: 't', ť: 't', ț: 't',
  ù: 'u', ú: 'u', û: 'u', ü: 'u', ũ: 'u', ū: 'u', ŭ: 'u', ů: 'u', ű: 'u', ų: 'u',
  ŵ: 'w',
  ý: 'y', ÿ: 'y', ŷ: 'y',
  ź: 'z', ż: 'z', ž: 'z',
  // Ligatures and letters with no single-character base form.
  æ: 'ae', œ: 'oe', ß: 'ss', þ: 'th', ð: 'd',
};

/**
 * Folds text into a form suitable for matching: lowercased, accents stripped,
 * punctuation reduced to spaces, whitespace collapsed.
 *
 * Used both to build each track's stored `search_text` and to normalise the
 * user's query, so `"beyonce"` matches `"Beyoncé"` and `"ac dc"` matches
 * `"AC/DC"`.
 */
export function normalizeForSearch(value: string): string {
  const lower = value.toLowerCase();

  let folded = '';
  for (const character of lower) {
    folded += FOLD_MAP[character] ?? character;
  }

  return folded
    // Keep letters, digits and spaces; everything else becomes a separator so
    // punctuation never blocks a match.
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Builds the searchable blob stored alongside a track. Nulls are skipped so
 * absent tags don't pad the string with placeholder words.
 */
export function buildSearchText(parts: (string | null | undefined)[]): string {
  return normalizeForSearch(parts.filter((part): part is string => Boolean(part)).join(' '));
}

import { SETTINGS_KEYS, readSetting, writeSetting } from '../../services/db/settingsRepository';

/**
 * Recently used queries, persisted so they survive a restart.
 *
 * Stored in the same SQLite settings table as everything else — no new
 * dependency, and it inherits the "reads never throw" behaviour.
 */

const MAX_RECENT = 8;

/** Ignore single characters: they're mid-typing noise, not intent. */
const MIN_LENGTH = 2;

export async function readRecentSearches(): Promise<string[]> {
  const raw = await readSetting(SETTINGS_KEYS.recentSearches);
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry): entry is string => typeof entry === 'string').slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

/**
 * Records a query, most recent first.
 *
 * De-duplicates case-insensitively so searching "Daft" then "daft" leaves one
 * entry rather than two that look identical in the list.
 */
export async function recordRecentSearch(query: string): Promise<string[]> {
  const trimmed = query.trim();
  if (trimmed.length < MIN_LENGTH) return readRecentSearches();

  const existing = await readRecentSearches();
  const withoutDuplicate = existing.filter(
    (entry) => entry.toLowerCase() !== trimmed.toLowerCase(),
  );
  const next = [trimmed, ...withoutDuplicate].slice(0, MAX_RECENT);

  await writeSetting(SETTINGS_KEYS.recentSearches, JSON.stringify(next));
  return next;
}

export async function clearRecentSearches(): Promise<void> {
  await writeSetting(SETTINGS_KEYS.recentSearches, JSON.stringify([]));
}

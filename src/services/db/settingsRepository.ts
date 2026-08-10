import { getDatabase } from './database';

/**
 * Key/value access for user preferences.
 *
 * Reads never throw: a missing table, a failed open, or an absent key all resolve
 * to the supplied fallback. A preference is never important enough to break a
 * screen over.
 */

/** Known keys, centralised so they can't drift between call sites. */
export const SETTINGS_KEYS = {
  paletteId: 'theme.paletteId',
  /** Serialised queue, position, and playback modes. See `playbackPersistence`. */
  playbackState: 'playback.state',
  /** JSON array of recent search queries, most recent first. */
  recentSearches: 'search.recent',
} as const;

export async function readSetting(key: string): Promise<string | null> {
  try {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string | null }>(
      'SELECT value FROM settings WHERE key = ?',
      [key],
    );
    return row?.value ?? null;
  } catch {
    return null;
  }
}

export async function writeSetting(key: string, value: string): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', [key, value]);
  } catch {
    // A preference that fails to persist still applies for this session.
  }
}

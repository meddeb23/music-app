import type { Track } from '../../types/track';
import { escapeLike } from '../../utils/search';
import { getDatabase } from './database';
import { SELECT_TRACK_COLUMNS, rowToTrack, type TrackRow } from './trackRepository';

/**
 * Track search.
 *
 * Tracks are the only collection large enough to need the database: albums,
 * artists, playlists and folders number in the tens or hundreds and are filtered
 * in JS, which reuses exactly the same matching rules instead of trying to
 * reimplement accent folding in SQL.
 *
 * Matching runs against the pre-normalised `search_text` column — populated since
 * R2 and indexed — so no per-row normalisation happens at query time.
 */

/**
 * Tracks matching every term, most relevant first.
 *
 * Terms are ANDed with one `LIKE` each. That's a full index scan on
 * `search_text` rather than a seek, since a leading `%` can't use an index — but
 * on a few thousand rows of short strings it's well under the frame budget, and
 * it avoids the FTS5 virtual table and its own sync problems. If a very large
 * library ever makes this slow, FTS5 is the upgrade path.
 */
export async function searchTracks(terms: string[], limit = 50): Promise<Track[]> {
  if (terms.length === 0) return [];

  const db = await getDatabase();

  const conditions = terms.map(() => `search_text LIKE ? ESCAPE '\\'`).join(' AND ');
  const params: (string | number)[] = terms.map((term) => `%${escapeLike(term)}%`);

  // Rank in SQL so `LIMIT` keeps the *best* matches rather than an arbitrary set.
  // Mirrors `matchRank`: whole-field prefix, then word-boundary, then anywhere.
  const first = escapeLike(terms[0]!);
  params.push(`${first}%`, `% ${first}%`, limit);

  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks
     WHERE ${conditions}
     ORDER BY
       CASE
         WHEN search_text LIKE ? ESCAPE '\\' THEN 0
         WHEN search_text LIKE ? ESCAPE '\\' THEN 1
         ELSE 2
       END,
       title COLLATE NOCASE ASC
     LIMIT ?`,
    params,
  );

  return rows.map(rowToTrack);
}

/** Total matches, so the UI can say "showing 50 of 214". */
export async function countMatchingTracks(terms: string[]): Promise<number> {
  if (terms.length === 0) return 0;

  const db = await getDatabase();
  const conditions = terms.map(() => `search_text LIKE ? ESCAPE '\\'`).join(' AND ');
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) AS count FROM tracks WHERE ${conditions}`,
    terms.map((term) => `%${escapeLike(term)}%`),
  );
  return row?.count ?? 0;
}

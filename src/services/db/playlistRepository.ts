import type { Playlist, Track } from '../../types/track';
import { getDatabase } from './database';
import { SELECT_TRACK_COLUMNS, rowToTrack, type TrackRow } from './trackRepository';

/**
 * Playlists, favourites, and play statistics.
 *
 * Positions are dense integers starting at 0 and are rewritten for the whole
 * playlist whenever the order changes. That's O(n) per reorder rather than the
 * clever fractional-index approach, which is the right trade at playlist sizes —
 * it keeps every read a plain `ORDER BY position` with no gaps to reason about.
 */

/** Timestamps are epoch milliseconds, matching the rest of the schema. */
function now(): number {
  return Date.now();
}

/**
 * Track columns prefixed with the `t` alias, for queries that join `tracks`.
 * Derived from the canonical list so the two can't drift apart.
 */
const QUALIFIED_TRACK_COLUMNS = SELECT_TRACK_COLUMNS.split(',')
  .map((column) => `t.${column.trim()}`)
  .join(', ');

type PlaylistRow = {
  id: number;
  name: string;
  description: string | null;
  created_at: number;
  updated_at: number;
  track_count: number;
  total_duration: number;
  artwork_uri: string | null;
};

function toPlaylist(row: PlaylistRow): Playlist {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    trackCount: row.track_count,
    totalDuration: row.total_duration ?? 0,
    artworkUri: row.artwork_uri,
  };
}

/**
 * Every playlist with its aggregates.
 *
 * LEFT JOIN so empty playlists still appear — a playlist you just created and
 * haven't filled yet must not vanish from the list.
 */
export async function getPlaylists(): Promise<Playlist[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<PlaylistRow>(
    `SELECT
       p.id, p.name, p.description, p.created_at, p.updated_at,
       COUNT(pt.id)                    AS track_count,
       COALESCE(SUM(t.duration), 0)    AS total_duration,
       MAX(t.artwork_uri)              AS artwork_uri
     FROM playlists p
     LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
     LEFT JOIN tracks t           ON t.id = pt.track_id
     GROUP BY p.id
     ORDER BY p.updated_at DESC`,
  );
  return rows.map(toPlaylist);
}

export async function getPlaylist(id: number): Promise<Playlist | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<PlaylistRow>(
    `SELECT
       p.id, p.name, p.description, p.created_at, p.updated_at,
       COUNT(pt.id)                 AS track_count,
       COALESCE(SUM(t.duration), 0) AS total_duration,
       MAX(t.artwork_uri)           AS artwork_uri
     FROM playlists p
     LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
     LEFT JOIN tracks t           ON t.id = pt.track_id
     WHERE p.id = ?
     GROUP BY p.id`,
    [id],
  );
  return row ? toPlaylist(row) : null;
}

/** Creates a playlist and returns its id. */
export async function createPlaylist(name: string, description?: string): Promise<number> {
  const db = await getDatabase();
  const timestamp = now();
  const result = await db.runAsync(
    'INSERT INTO playlists (name, description, created_at, updated_at) VALUES (?, ?, ?, ?)',
    [name.trim(), description?.trim() ?? null, timestamp, timestamp],
  );
  return result.lastInsertRowId;
}

export async function renamePlaylist(
  id: number,
  name: string,
  description?: string | null,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ?', [
    name.trim(),
    description?.trim() ?? null,
    now(),
    id,
  ]);
}

/** Deletes a playlist. Its entries go with it via ON DELETE CASCADE. */
export async function deletePlaylist(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM playlists WHERE id = ?', [id]);
}

async function touchPlaylist(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE playlists SET updated_at = ? WHERE id = ?', [now(), id]);
}

/** Tracks in a playlist, in the user's order. */
export async function getPlaylistTracks(playlistId: number): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${QUALIFIED_TRACK_COLUMNS}
     FROM playlist_tracks pt
     JOIN tracks t ON t.id = pt.track_id
     WHERE pt.playlist_id = ?
     ORDER BY pt.position ASC`,
    [playlistId],
  );
  return rows.map(rowToTrack);
}

/**
 * Appends tracks to the end of a playlist.
 *
 * Duplicates are allowed — if someone deliberately adds a track twice, that's
 * their call, and silently de-duplicating would be surprising.
 */
export async function addTracksToPlaylist(
  playlistId: number,
  trackIds: string[],
): Promise<number> {
  if (trackIds.length === 0) return 0;

  const db = await getDatabase();
  const row = await db.getFirstAsync<{ next: number }>(
    'SELECT COALESCE(MAX(position) + 1, 0) AS next FROM playlist_tracks WHERE playlist_id = ?',
    [playlistId],
  );
  let position = row?.next ?? 0;
  const timestamp = now();

  const statement = await db.prepareAsync(
    `INSERT INTO playlist_tracks (playlist_id, track_id, position, added_at)
     VALUES (?, ?, ?, ?)`,
  );

  try {
    await db.withTransactionAsync(async () => {
      for (const trackId of trackIds) {
        await statement.executeAsync([playlistId, trackId, position, timestamp]);
        position += 1;
      }
    });
  } finally {
    await statement.finalizeAsync();
  }

  await touchPlaylist(playlistId);
  return trackIds.length;
}

/** Removes the entry at `position`, then closes the gap it left. */
export async function removeTrackAtPosition(
  playlistId: number,
  position: number,
): Promise<void> {
  const db = await getDatabase();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM playlist_tracks WHERE playlist_id = ? AND position = ?', [
      playlistId,
      position,
    ]);
    // Keep positions dense so `ORDER BY position` never has holes.
    await db.runAsync(
      'UPDATE playlist_tracks SET position = position - 1 WHERE playlist_id = ? AND position > ?',
      [playlistId, position],
    );
  });

  await touchPlaylist(playlistId);
}

/**
 * Moves the entry at `from` to `to`, rewriting the affected positions.
 *
 * Done by reading the current ids, reordering in JS, and writing every position
 * back. Fiddly index shifting in SQL is where this kind of code goes wrong, and
 * playlists are small enough that the extra writes don't matter.
 */
export async function movePlaylistTrack(
  playlistId: number,
  from: number,
  to: number,
): Promise<void> {
  if (from === to) return;

  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number }>(
    'SELECT id FROM playlist_tracks WHERE playlist_id = ? ORDER BY position ASC',
    [playlistId],
  );
  if (from < 0 || to < 0 || from >= rows.length || to >= rows.length) return;

  const ids = rows.map((row) => row.id);
  const [moved] = ids.splice(from, 1);
  ids.splice(to, 0, moved!);

  const statement = await db.prepareAsync(
    'UPDATE playlist_tracks SET position = ? WHERE id = ?',
  );
  try {
    await db.withTransactionAsync(async () => {
      for (let index = 0; index < ids.length; index += 1) {
        await statement.executeAsync([index, ids[index]!]);
      }
    });
  } finally {
    await statement.finalizeAsync();
  }

  await touchPlaylist(playlistId);
}

// ------------------------------------------------------------------ favourites

export async function isFavourite(trackId: string): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ one: number }>(
    'SELECT 1 AS one FROM favourites WHERE track_id = ?',
    [trackId],
  );
  return row !== null;
}

/** Adds or removes a favourite, returning the new state. */
export async function toggleFavourite(trackId: string): Promise<boolean> {
  const db = await getDatabase();
  const already = await isFavourite(trackId);

  if (already) {
    await db.runAsync('DELETE FROM favourites WHERE track_id = ?', [trackId]);
    return false;
  }

  await db.runAsync('INSERT OR IGNORE INTO favourites (track_id, added_at) VALUES (?, ?)', [
    trackId,
    now(),
  ]);
  return true;
}

/** Every favourite track id, for marking up lists without a query per row. */
export async function getFavouriteIds(): Promise<Set<string>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ track_id: string }>('SELECT track_id FROM favourites');
  return new Set(rows.map((row) => row.track_id));
}

// ----------------------------------------------------------------- play stats

/**
 * Records that a track was played.
 *
 * Called when playback of a track *starts*, not when it finishes — a skipped
 * track still says something about what the user reaches for, and waiting for
 * completion would miss most of the signal.
 */
export async function recordPlay(trackId: string): Promise<void> {
  try {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO play_stats (track_id, play_count, last_played_at)
       VALUES (?, 1, ?)
       ON CONFLICT(track_id) DO UPDATE SET
         play_count     = play_count + 1,
         last_played_at = excluded.last_played_at`,
      [trackId, now()],
    );
  } catch {
    // Statistics are never worth failing playback over.
  }
}

/** Auto-playlist queries. All return tracks ready to play. */

export async function getFavouriteTracks(): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${QUALIFIED_TRACK_COLUMNS} FROM favourites f
     JOIN tracks t ON t.id = f.track_id
     ORDER BY f.added_at DESC`,
  );
  return rows.map(rowToTrack);
}

export async function getRecentlyAddedTracks(limit = 100): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${QUALIFIED_TRACK_COLUMNS} FROM tracks t ORDER BY t.creation_time DESC LIMIT ?`,
    [limit],
  );
  return rows.map(rowToTrack);
}

export async function getMostPlayedTracks(limit = 100): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${QUALIFIED_TRACK_COLUMNS} FROM play_stats s
     JOIN tracks t ON t.id = s.track_id
     WHERE s.play_count > 0
     ORDER BY s.play_count DESC, s.last_played_at DESC
     LIMIT ?`,
    [limit],
  );
  return rows.map(rowToTrack);
}

export async function getRecentlyPlayedTracks(limit = 100): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${QUALIFIED_TRACK_COLUMNS} FROM play_stats s
     JOIN tracks t ON t.id = s.track_id
     WHERE s.last_played_at IS NOT NULL
     ORDER BY s.last_played_at DESC
     LIMIT ?`,
    [limit],
  );
  return rows.map(rowToTrack);
}

/** Counts for the auto-playlist cards, without fetching the tracks. */
export async function getAutoPlaylistCounts(): Promise<{
  favourites: number;
  mostPlayed: number;
  recentlyPlayed: number;
}> {
  const db = await getDatabase();
  const favourites = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM favourites',
  );
  const played = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM play_stats WHERE play_count > 0',
  );
  return {
    favourites: favourites?.count ?? 0,
    mostPlayed: played?.count ?? 0,
    recentlyPlayed: played?.count ?? 0,
  };
}


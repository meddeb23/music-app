import type { SQLiteDatabase } from 'expo-sqlite';

import type { Album, Artist, Track, TrackSort } from '../../types/track';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST } from '../../types/track';
import { folderFromUri } from '../../utils/path';
import { buildSearchText } from '../../utils/search';
import { getDatabase, PARSER_VERSION } from './database';

/**
 * All SQL for the library lives here. Screens and providers call these functions
 * and never see a query string.
 */

/**
 * Shape of a `tracks` row as SQLite returns it.
 * Exported so `playlistRepository` can reuse the same mapping.
 */
export type TrackRow = {
  id: string;
  uri: string;
  filename: string;
  title: string;
  artist: string | null;
  album: string | null;
  album_artist: string | null;
  track_number: number | null;
  disc_number: number | null;
  year: number | null;
  genre: string | null;
  duration: number;
  artwork_uri: string | null;
  creation_time: number;
  modification_time: number;
  file_size: number;
};

/** Maps a raw row to a `Track`. Exported for reuse by other repositories. */
export function rowToTrack(row: TrackRow): Track {
  return {
    id: row.id,
    uri: row.uri,
    filename: row.filename,
    title: row.title,
    artist: row.artist,
    album: row.album,
    albumArtist: row.album_artist,
    trackNumber: row.track_number,
    discNumber: row.disc_number,
    year: row.year,
    genre: row.genre,
    duration: row.duration,
    artworkUri: row.artwork_uri,
    creationTime: row.creation_time,
    modificationTime: row.modification_time,
    fileSize: row.file_size,
  };
}

/**
 * What a rescan needs to decide whether a file must be re-parsed: if size,
 * mtime and parser version all match, the tags can't have changed.
 */
export type TrackFingerprint = {
  modificationTime: number;
  fileSize: number;
  parsedVersion: number;
};

export const SELECT_TRACK_COLUMNS = `id, uri, filename, title, artist, album, album_artist,
  track_number, disc_number, year, genre, duration, artwork_uri,
  creation_time, modification_time, file_size`;

/** ORDER BY clauses per sort mode. Not user input — safe to interpolate. */
const ORDER_BY: Record<TrackSort, string> = {
  // NOCASE so "abba" and "ABBA" sort together rather than in ASCII order.
  title: 'title COLLATE NOCASE ASC',
  artist: 'artist COLLATE NOCASE ASC, album COLLATE NOCASE ASC, track_number ASC',
  album: 'album COLLATE NOCASE ASC, disc_number ASC, track_number ASC',
  dateAdded: 'creation_time DESC',
  duration: 'duration DESC',
};

/** Every track, ordered by `sort`. */
export async function getAllTracks(sort: TrackSort = 'title'): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks ORDER BY ${ORDER_BY[sort]}`,
  );
  return rows.map(rowToTrack);
}

/** Fingerprints for every known track, keyed by id. */
export async function getTrackFingerprints(): Promise<Map<string, TrackFingerprint>> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: string;
    modification_time: number;
    file_size: number;
    parsed_version: number;
  }>('SELECT id, modification_time, file_size, parsed_version FROM tracks');

  const fingerprints = new Map<string, TrackFingerprint>();
  for (const row of rows) {
    fingerprints.set(row.id, {
      modificationTime: row.modification_time,
      fileSize: row.file_size,
      parsedVersion: row.parsed_version,
    });
  }
  return fingerprints;
}

/**
 * Inserts or updates tracks in one transaction.
 *
 * Batched because a scan can produce thousands of rows and committing each
 * individually is orders of magnitude slower. A prepared statement is reused
 * across the batch.
 *
 * **`ON CONFLICT … DO UPDATE`, never `INSERT OR REPLACE`.** `REPLACE` deletes the
 * conflicting row before inserting the new one, which fires `ON DELETE CASCADE`
 * on everything referencing it — playlist entries, favourites, play counts. Since
 * a rescan re-parses any file whose mtime changed, `REPLACE` would silently strip
 * retagged tracks out of the user's playlists. A true upsert leaves the row
 * identity intact.
 */
export async function upsertTracks(tracks: Track[]): Promise<void> {
  if (tracks.length === 0) return;

  const db = await getDatabase();
  const statement = await db.prepareAsync(
    `INSERT INTO tracks (
       id, uri, filename, title, artist, album, album_artist,
       track_number, disc_number, year, genre, duration, artwork_uri,
       creation_time, modification_time, file_size, parsed_version, search_text,
       folder_path
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       folder_path       = excluded.folder_path,
       uri               = excluded.uri,
       filename          = excluded.filename,
       title             = excluded.title,
       artist            = excluded.artist,
       album             = excluded.album,
       album_artist      = excluded.album_artist,
       track_number      = excluded.track_number,
       disc_number       = excluded.disc_number,
       year              = excluded.year,
       genre             = excluded.genre,
       duration          = excluded.duration,
       artwork_uri       = excluded.artwork_uri,
       creation_time     = excluded.creation_time,
       modification_time = excluded.modification_time,
       file_size         = excluded.file_size,
       parsed_version    = excluded.parsed_version,
       search_text       = excluded.search_text`,
  );

  try {
    await db.withTransactionAsync(async () => {
      for (const track of tracks) {
        await statement.executeAsync([
          track.id,
          track.uri,
          track.filename,
          track.title,
          track.artist,
          track.album,
          track.albumArtist,
          track.trackNumber,
          track.discNumber,
          track.year,
          track.genre,
          track.duration,
          track.artworkUri,
          track.creationTime,
          track.modificationTime,
          track.fileSize,
          PARSER_VERSION,
          buildSearchText([track.title, track.artist, track.album, track.albumArtist]),
          // Derived rather than stored on the Track, so there's one definition of
          // "which folder is this in" shared with the migration-4 backfill.
          folderFromUri(track.uri),
        ]);
      }
    });
  } finally {
    await statement.finalizeAsync();
  }
}

/**
 * Removes tracks whose files are gone.
 *
 * Takes the ids that *do* exist and deletes everything else, chunked to stay
 * under SQLite's bound-variable limit (999 by default).
 */
export async function deleteTracksMissingFrom(existingIds: Set<string>): Promise<number> {
  const db = await getDatabase();

  if (existingIds.size === 0) {
    const result = await db.runAsync('DELETE FROM tracks');
    return result.changes;
  }

  const ids = [...existingIds];
  const CHUNK = 500;

  // Collect the doomed ids first rather than deleting inside the loop, so a
  // chunked NOT IN can't delete rows that a later chunk would have spared.
  const doomed = new Set<string>(
    (await db.getAllAsync<{ id: string }>('SELECT id FROM tracks')).map((row) => row.id),
  );
  for (const id of ids) doomed.delete(id);
  if (doomed.size === 0) return 0;

  const toDelete = [...doomed];
  let deleted = 0;

  await db.withTransactionAsync(async () => {
    for (let i = 0; i < toDelete.length; i += CHUNK) {
      const chunk = toDelete.slice(i, i + CHUNK);
      const placeholders = chunk.map(() => '?').join(', ');
      const result = await db.runAsync(
        `DELETE FROM tracks WHERE id IN (${placeholders})`,
        chunk,
      );
      deleted += result.changes;
    }
  });

  return deleted;
}

/**
 * Albums, grouped by (album, album_artist).
 *
 * `COALESCE(album_artist, artist)` matters: most files tag only the track
 * artist, and without the fallback every such album would group under "unknown".
 * `MAX(artwork_uri)` picks an arbitrary non-null cover from the album's tracks.
 */
export async function getAlbums(): Promise<Album[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    title: string | null;
    artist: string | null;
    track_count: number;
    total_duration: number;
    artwork_uri: string | null;
    year: number | null;
  }>(
    `SELECT
       album                            AS title,
       COALESCE(album_artist, artist)   AS artist,
       COUNT(*)                         AS track_count,
       SUM(duration)                    AS total_duration,
       MAX(artwork_uri)                 AS artwork_uri,
       MIN(year)                        AS year
     FROM tracks
     GROUP BY LOWER(COALESCE(album, ?)), LOWER(COALESCE(album_artist, artist, ?))
     ORDER BY title COLLATE NOCASE ASC`,
    [UNKNOWN_ALBUM, UNKNOWN_ARTIST],
  );

  return rows.map((row) => ({
    key: `${(row.artist ?? UNKNOWN_ARTIST).toLowerCase()}|${(row.title ?? UNKNOWN_ALBUM).toLowerCase()}`,
    title: row.title ?? UNKNOWN_ALBUM,
    artist: row.artist,
    trackCount: row.track_count,
    totalDuration: row.total_duration ?? 0,
    artworkUri: row.artwork_uri,
    year: row.year,
  }));
}

/** Artists, grouped case-insensitively on the effective album artist. */
export async function getArtists(): Promise<Artist[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    name: string | null;
    track_count: number;
    album_count: number;
    artwork_uri: string | null;
  }>(
    `SELECT
       COALESCE(album_artist, artist)          AS name,
       COUNT(*)                                AS track_count,
       COUNT(DISTINCT LOWER(COALESCE(album, ?))) AS album_count,
       MAX(artwork_uri)                        AS artwork_uri
     FROM tracks
     GROUP BY LOWER(COALESCE(album_artist, artist, ?))
     ORDER BY name COLLATE NOCASE ASC`,
    [UNKNOWN_ALBUM, UNKNOWN_ARTIST],
  );

  return rows.map((row) => ({
    name: row.name ?? UNKNOWN_ARTIST,
    trackCount: row.track_count,
    albumCount: row.album_count,
    artworkUri: row.artwork_uri,
  }));
}

/** Tracks on one album, in disc/track order. */
export async function getAlbumTracks(
  album: string | null,
  albumArtist: string | null,
): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks
     WHERE LOWER(COALESCE(album, ?)) = LOWER(?)
       AND LOWER(COALESCE(album_artist, artist, ?)) = LOWER(?)
     ORDER BY disc_number ASC, track_number ASC, title COLLATE NOCASE ASC`,
    [UNKNOWN_ALBUM, album ?? UNKNOWN_ALBUM, UNKNOWN_ARTIST, albumArtist ?? UNKNOWN_ARTIST],
  );
  return rows.map(rowToTrack);
}

/** Every track credited to one artist, grouped by album. */
export async function getArtistTracks(name: string): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks
     WHERE LOWER(COALESCE(album_artist, artist, ?)) = LOWER(?)
     ORDER BY album COLLATE NOCASE ASC, disc_number ASC, track_number ASC`,
    [UNKNOWN_ARTIST, name],
  );
  return rows.map(rowToTrack);
}

/**
 * Fetches tracks by id, returned as a map so callers can rebuild their own
 * ordering. Ids that no longer exist are simply absent — used when restoring a
 * saved queue whose files may have been deleted.
 *
 * Chunked to stay under SQLite's bound-variable limit.
 */
export async function getTracksByIds(ids: string[]): Promise<Map<string, Track>> {
  const found = new Map<string, Track>();
  if (ids.length === 0) return found;

  const db = await getDatabase();
  const CHUNK = 500;

  for (let i = 0; i < ids.length; i += CHUNK) {
    const chunk = ids.slice(i, i + CHUNK);
    const placeholders = chunk.map(() => '?').join(', ');
    const rows = await db.getAllAsync<TrackRow>(
      `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks WHERE id IN (${placeholders})`,
      chunk,
    );
    for (const row of rows) found.set(row.id, rowToTrack(row));
  }

  return found;
}

/** Number of tracks currently stored. Cheaper than fetching them all. */
export async function getTrackCount(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>('SELECT COUNT(*) AS count FROM tracks');
  return row?.count ?? 0;
}

/** Drops every track. Used by "rescan from scratch". */
export async function clearTracks(): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('DELETE FROM tracks');
}

/** Exposed for tests and diagnostics that need raw access. */
export async function withDatabase<T>(task: (db: SQLiteDatabase) => Promise<T>): Promise<T> {
  return task(await getDatabase());
}

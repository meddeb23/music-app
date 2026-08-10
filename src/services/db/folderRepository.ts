import type { FolderStat } from '../../features/folders/folderTree';
import type { Track } from '../../types/track';
import { getDatabase } from './database';
import { SELECT_TRACK_COLUMNS, rowToTrack, type TrackRow } from './trackRepository';

/**
 * Folder view queries.
 *
 * Only *leaf* folders live in the database — the directories files actually sit
 * in. Intermediate directories and the browsable tree are derived in
 * `folderTree.ts`, which keeps this layer to plain aggregation.
 */

/**
 * Every folder that directly contains at least one track.
 *
 * Rows with a null `folder_path` are skipped rather than bucketed under an
 * "unknown" folder: that only happens if a URI wasn't a `file://` path, in which
 * case there is no meaningful folder to show.
 */
export async function getFolderStats(): Promise<FolderStat[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    folder_path: string;
    track_count: number;
    total_duration: number;
  }>(
    `SELECT
       folder_path,
       COUNT(*)                     AS track_count,
       COALESCE(SUM(duration), 0)   AS total_duration
     FROM tracks
     WHERE folder_path IS NOT NULL AND folder_path <> ''
     GROUP BY folder_path
     ORDER BY folder_path ASC`,
  );

  return rows.map((row) => ({
    path: row.folder_path,
    trackCount: row.track_count,
    totalDuration: row.total_duration ?? 0,
  }));
}

/** Tracks sitting directly in one folder, not including subfolders. */
export async function getFolderTracks(path: string): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks
     WHERE folder_path = ?
     ORDER BY disc_number ASC, track_number ASC, filename COLLATE NOCASE ASC`,
    [path],
  );
  return rows.map(rowToTrack);
}

/**
 * Every track in a folder *and* all of its subfolders, for "play this folder".
 *
 * `LIKE path || '/%'` catches descendants; the exact match catches the folder
 * itself. The `/` in the pattern matters — without it, `/Music/Live` would also
 * match a sibling called `/Music/LiveSets`.
 */
export async function getFolderTracksRecursive(path: string): Promise<Track[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<TrackRow>(
    `SELECT ${SELECT_TRACK_COLUMNS} FROM tracks
     WHERE folder_path = ? OR folder_path LIKE ? ESCAPE '\\'
     ORDER BY folder_path COLLATE NOCASE ASC,
              disc_number ASC, track_number ASC,
              filename COLLATE NOCASE ASC`,
    [path, `${escapeLikePattern(path)}/%`],
  );
  return rows.map(rowToTrack);
}

/**
 * Escapes LIKE wildcards in a path.
 *
 * `_` matches any character in LIKE, and it is entirely ordinary in folder
 * names — `My_Music` would otherwise also match `MyXMusic`.
 */
function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

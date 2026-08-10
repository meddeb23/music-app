import * as SQLite from 'expo-sqlite';

import { folderFromUri } from '../../utils/path';

/**
 * Database handle and schema migrations.
 *
 * Migrations are forward-only and keyed off SQLite's own `user_version`, so
 * there's no bookkeeping table to keep in sync. Each entry runs exactly once, in
 * order; to change the schema, append a new one — never edit an existing one,
 * since installed devices have already run it.
 */

const DATABASE_NAME = 'music.db';

type Migration = {
  version: number;
  statements: string[];
  /**
   * Optional code step, run after `statements` and inside the same transaction.
   *
   * For data transformations SQL can't express readably — deriving folder paths
   * from URIs, for instance, where a pure-SQL `dirname` is a `rtrim`/`replace`
   * trick that nobody should have to decode later.
   */
  run?: (db: SQLite.SQLiteDatabase) => Promise<void>;
};

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    statements: [
      /*
       * One row per audio file. Artist and album are denormalised onto the track
       * rather than joined from separate tables: the library is read-heavy,
       * every list needs the artist name, and a few thousand duplicated strings
       * cost far less than a join on every scroll. Albums and artists are
       * derived with GROUP BY at query time.
       */
      `CREATE TABLE IF NOT EXISTS tracks (
         id                TEXT PRIMARY KEY NOT NULL,
         uri               TEXT NOT NULL,
         filename          TEXT NOT NULL,
         title             TEXT NOT NULL,
         artist            TEXT,
         album             TEXT,
         album_artist      TEXT,
         track_number      INTEGER,
         disc_number       INTEGER,
         year              INTEGER,
         genre             TEXT,
         duration          REAL NOT NULL DEFAULT 0,
         artwork_uri       TEXT,
         creation_time     INTEGER NOT NULL DEFAULT 0,
         modification_time INTEGER NOT NULL DEFAULT 0,
         -- Lets an incremental rescan skip files whose bytes can't have changed.
         file_size         INTEGER NOT NULL DEFAULT 0,
         -- Bumped when the parser changes, to force a re-parse of old rows.
         parsed_version    INTEGER NOT NULL DEFAULT 0,
         -- Case- and accent-folded title+artist+album, for R5's search.
         search_text       TEXT NOT NULL DEFAULT ''
       )`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_title ON tracks (title)`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_artist ON tracks (artist)`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks (album, album_artist)`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_created ON tracks (creation_time)`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_search ON tracks (search_text)`,
    ],
  },
  {
    version: 2,
    statements: [
      /*
       * Key/value store for user preferences. Deliberately SQLite rather than
       * AsyncStorage: AsyncStorage is a native module, and adding one would force
       * a rebuild, whereas a migration ships in the JS bundle.
       */
      `CREATE TABLE IF NOT EXISTS settings (
         key   TEXT PRIMARY KEY NOT NULL,
         value TEXT
       )`,
    ],
  },
  {
    version: 3,
    statements: [
      `CREATE TABLE IF NOT EXISTS playlists (
         id          INTEGER PRIMARY KEY AUTOINCREMENT,
         name        TEXT NOT NULL,
         description TEXT,
         created_at  INTEGER NOT NULL,
         updated_at  INTEGER NOT NULL
       )`,
      /*
       * A surrogate key rather than (playlist_id, position): positions are
       * rewritten wholesale on reorder, and a composite primary key on position
       * would collide mid-update. A track may legitimately appear in a playlist
       * more than once, so (playlist_id, track_id) is not unique either.
       *
       * ON DELETE CASCADE is safe now that `upsertTracks` does a true upsert —
       * see the comment there. It only fires for genuinely deleted files.
       */
      `CREATE TABLE IF NOT EXISTS playlist_tracks (
         id          INTEGER PRIMARY KEY AUTOINCREMENT,
         playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
         track_id    TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
         position    INTEGER NOT NULL,
         added_at    INTEGER NOT NULL
       )`,
      `CREATE INDEX IF NOT EXISTS idx_playlist_tracks_order
         ON playlist_tracks (playlist_id, position)`,
      `CREATE INDEX IF NOT EXISTS idx_playlist_tracks_track
         ON playlist_tracks (track_id)`,

      /*
       * Favourites and play stats live in their own tables rather than as columns
       * on `tracks` for the same reason: a rescan rewrites track rows, and
       * user-generated data must not ride along with scanner-owned data.
       */
      `CREATE TABLE IF NOT EXISTS favourites (
         track_id TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
         added_at INTEGER NOT NULL
       )`,
      `CREATE TABLE IF NOT EXISTS play_stats (
         track_id       TEXT PRIMARY KEY NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
         play_count     INTEGER NOT NULL DEFAULT 0,
         last_played_at INTEGER
       )`,
      `CREATE INDEX IF NOT EXISTS idx_play_stats_count ON play_stats (play_count DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_play_stats_recent ON play_stats (last_played_at DESC)`,
    ],
  },
  {
    version: 4,
    statements: [
      // Folder view groups on this exactly the way albums group on `album`.
      `ALTER TABLE tracks ADD COLUMN folder_path TEXT`,
      `CREATE INDEX IF NOT EXISTS idx_tracks_folder ON tracks (folder_path)`,
    ],
    /**
     * Backfills folder paths from the `uri` already stored on every row.
     *
     * No file is opened and nothing is re-parsed, so an existing library gets
     * folder view without a rescan — the URI is all the information needed.
     */
    async run(db) {
      const rows = await db.getAllAsync<{ id: string; uri: string }>(
        'SELECT id, uri FROM tracks',
      );
      if (rows.length === 0) return;

      const statement = await db.prepareAsync(
        'UPDATE tracks SET folder_path = ? WHERE id = ?',
      );
      try {
        for (const row of rows) {
          await statement.executeAsync([folderFromUri(row.uri), row.id]);
        }
      } finally {
        await statement.finalizeAsync();
      }
    },
  },
];

/** Schema version this build expects. Derived, so it can't drift. */
const TARGET_VERSION = MIGRATIONS.reduce((max, m) => Math.max(max, m.version), 0);

/**
 * Bump this when a parser change means existing rows should be re-parsed.
 * The scan compares it against each row's `parsed_version`.
 *
 * Note this is *not* bumped for folder view: `folder_path` is derived from the
 * stored URI, so migration 4 backfills it without re-reading any file.
 */
export const PARSER_VERSION = 1;

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = row?.user_version ?? 0;
  if (currentVersion >= TARGET_VERSION) return;

  for (const migration of MIGRATIONS) {
    if (migration.version <= currentVersion) continue;

    // Each migration is atomic: a failure part-way leaves user_version behind
    // and the whole thing is retried on next launch rather than half-applied.
    await db.withTransactionAsync(async () => {
      for (const statement of migration.statements) {
        await db.execAsync(statement);
      }
      await migration.run?.(db);
    });
    // PRAGMA can't be parameterised, and the value is an integer literal.
    await db.execAsync(`PRAGMA user_version = ${migration.version}`);
  }
}

/**
 * Opens the database, applying migrations once. Concurrent callers share a
 * single open+migrate promise.
 */
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  databasePromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
    // WAL gives us concurrent reads during a write-heavy scan; foreign keys are
    // off by default in SQLite and R4 will rely on them for playlists.
    await db.execAsync('PRAGMA journal_mode = WAL');
    await db.execAsync('PRAGMA foreign_keys = ON');
    await migrate(db);
    return db;
  })().catch((error: unknown) => {
    // Don't cache a failed open — the next call should retry from scratch.
    databasePromise = null;
    throw error;
  });

  return databasePromise;
}

/**
 * Closes and forgets the handle. Only needed when wiping the library; normal
 * operation keeps it open for the process lifetime.
 */
export async function closeDatabase(): Promise<void> {
  const pending = databasePromise;
  databasePromise = null;
  if (!pending) return;

  try {
    const db = await pending;
    await db.closeAsync();
  } catch {
    // Already closed or never opened cleanly.
  }
}

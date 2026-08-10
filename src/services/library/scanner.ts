import * as MediaLibrary from 'expo-media-library/legacy';

import type { Track } from '../../types/track';
import { titleFromFilename } from '../../utils/format';
import {
  artworkKey,
  cacheArtwork,
  findCachedArtwork,
  pruneArtworkCache,
} from '../artwork/artworkCache';
import { PARSER_VERSION } from '../db/database';
import {
  deleteTracksMissingFrom,
  getAllTracks,
  getTrackFingerprints,
  upsertTracks,
} from '../db/trackRepository';
import { readMetadata, type ParsedMetadata } from '../metadata';

/** Page size for MediaStore paging. Large enough to be few round-trips. */
const PAGE_SIZE = 200;

/**
 * Tracks shorter than this are almost always notification blips, voice-memo
 * fragments, or app sound effects rather than music.
 */
const MIN_DURATION_SECONDS = 10;

/**
 * How many parsed tracks to accumulate before committing. Balances transaction
 * overhead against how much work is lost if a scan is cancelled.
 */
const UPSERT_BATCH_SIZE = 100;

/**
 * Parse this many files between yields to the event loop. Tag reads are quick
 * but `FileHandle.readBytes` is synchronous, so without yielding a large library
 * would freeze the UI for the whole scan.
 */
const YIELD_EVERY = 8;

const AUDIO_EXTENSIONS = new Set([
  'mp3',
  'm4a',
  'm4b',
  'aac',
  'flac',
  'ogg',
  'oga',
  'opus',
  'wav',
  'wma',
]);

/**
 * Directory names Android uses for system audio. MediaStore reports these as
 * audio assets, but none of them are music the user wants in a library.
 */
const EXCLUDED_DIRECTORY_PATTERN =
  /\/(ringtones|notifications|alarms|ui|media\/audio|android\/data|whatsapp\/media\/whatsapp voice notes)\//i;

export type ScanPhase = 'enumerating' | 'reading-tags' | 'saving';

export type ScanProgress = {
  phase: ScanPhase;
  /** Files inspected so far. */
  scanned: number;
  /** Total MediaStore reports, or `null` before the first page returns. */
  total: number | null;
  /** Files that survived filtering. */
  kept: number;
  /** Files whose tags were actually read this pass (the rest were unchanged). */
  parsed: number;
};

export type ScanOptions = {
  onProgress?: (progress: ScanProgress) => void;
  /** Lets a caller abandon an in-flight scan, e.g. on unmount. */
  signal?: AbortSignal;
  /** Re-read tags even for files that look unchanged. */
  force?: boolean;
};

function extensionOf(filename: string): string {
  const match = /\.([^.]+)$/.exec(filename);
  return match ? match[1]!.toLowerCase() : '';
}

/**
 * Whether an asset looks like a real music file.
 *
 * The directory check only applies when the URI is a filesystem path — some
 * Android versions hand back opaque `content://` URIs, and there we'd rather
 * keep a possible ringtone than silently drop real music.
 */
function isMusic(asset: MediaLibrary.Asset): boolean {
  if (asset.duration < MIN_DURATION_SECONDS) return false;
  if (!AUDIO_EXTENSIONS.has(extensionOf(asset.filename))) return false;
  if (asset.uri.startsWith('file://') && EXCLUDED_DIRECTORY_PATTERN.test(asset.uri)) return false;
  return true;
}

/** Walks MediaStore and returns the audio assets that look like music. */
async function enumerateAudioAssets(
  options: ScanOptions,
  report: (scanned: number, total: number | null, kept: number) => void,
): Promise<MediaLibrary.Asset[]> {
  const assets: MediaLibrary.Asset[] = [];
  let scanned = 0;
  let total: number | null = null;
  let after: string | undefined;

  for (;;) {
    if (options.signal?.aborted) break;

    const page = await MediaLibrary.getAssetsAsync({
      mediaType: 'audio',
      first: PAGE_SIZE,
      after,
      sortBy: [['creationTime', false]],
    });

    total ??= page.totalCount;

    for (const asset of page.assets) {
      scanned += 1;
      if (isMusic(asset)) assets.push(asset);
    }

    report(scanned, total, assets.length);

    // `hasNextPage` alone can loop forever if a page comes back empty without
    // advancing the cursor, so require real forward progress too.
    if (!page.hasNextPage || page.assets.length === 0 || page.endCursor === after) break;
    after = page.endCursor;
  }

  return assets;
}

/** Hands control back to the event loop so the UI can paint mid-scan. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Reads one file's tags and turns it into a `Track`.
 *
 * Everything is best-effort: a file whose tags can't be read still becomes a
 * playable track with a filename-derived title.
 */
async function buildTrack(asset: MediaLibrary.Asset): Promise<Track> {
  const fallbackTitle = titleFromFilename(asset.filename);

  let fileSize = 0;
  let artworkUri: string | null = null;
  let metadata: ParsedMetadata = {};

  try {
    const result = await readMetadata(asset.uri);
    metadata = result.metadata;
    fileSize = result.fileSize;
  } catch {
    // Leave the defaults; the track is still playable.
  }

  const album = metadata.album ?? null;
  const albumArtist = metadata.albumArtist ?? metadata.artist ?? null;

  if (metadata.artwork) {
    const key = artworkKey(albumArtist, album, asset.id);
    // Another track from the same album may already have written this cover, in
    // which case we skip the decode-and-resize entirely.
    artworkUri = findCachedArtwork(key) ?? (await cacheArtwork(key, metadata.artwork));
  } else {
    // Even with no artwork in *this* file, a sibling track may have supplied the
    // album's cover already.
    artworkUri = findCachedArtwork(artworkKey(albumArtist, album, asset.id));
  }

  return {
    id: asset.id,
    uri: asset.uri,
    filename: asset.filename,
    title: metadata.title ?? fallbackTitle,
    artist: metadata.artist ?? null,
    album,
    albumArtist,
    trackNumber: metadata.trackNumber ?? null,
    discNumber: metadata.discNumber ?? null,
    year: metadata.year ?? null,
    genre: metadata.genre ?? null,
    duration: asset.duration,
    artworkUri,
    creationTime: asset.creationTime,
    modificationTime: asset.modificationTime,
    fileSize,
  };
}

/**
 * Scans the device and returns the resulting library, newest-first by default.
 *
 * Incremental: a file whose `modificationTime` matches what we stored, and which
 * was parsed by the current `PARSER_VERSION`, is left alone. Only new, changed,
 * and stale-parse files are opened, so the second launch of a large library
 * costs a MediaStore enumeration and nothing more.
 *
 * We compare `modificationTime` rather than size because MediaStore doesn't
 * report file size; the stored `file_size` comes from the parse and is kept for
 * diagnostics.
 */
export async function scanLibrary(options: ScanOptions = {}): Promise<Track[]> {
  const { onProgress, signal, force = false } = options;

  let scanned = 0;
  let total: number | null = null;
  let kept = 0;
  let parsed = 0;

  const report = (phase: ScanPhase) => {
    onProgress?.({ phase, scanned, total, kept, parsed });
  };

  const assets = await enumerateAudioAssets(options, (s, t, k) => {
    scanned = s;
    total = t;
    kept = k;
    report('enumerating');
  });

  if (signal?.aborted) return getAllTracks();

  const fingerprints = await getTrackFingerprints();
  const existingIds = new Set<string>();
  const pending: Track[] = [];

  scanned = 0;
  total = assets.length;
  report('reading-tags');

  for (let index = 0; index < assets.length; index += 1) {
    if (signal?.aborted) break;

    const asset = assets[index]!;
    existingIds.add(asset.id);
    scanned = index + 1;

    const known = fingerprints.get(asset.id);
    const unchanged =
      !force &&
      known !== undefined &&
      known.modificationTime === asset.modificationTime &&
      known.parsedVersion === PARSER_VERSION;

    if (!unchanged) {
      pending.push(await buildTrack(asset));
      parsed += 1;

      if (pending.length >= UPSERT_BATCH_SIZE) {
        await upsertTracks(pending.splice(0, pending.length));
      }
    }

    if (index % YIELD_EVERY === 0) {
      report('reading-tags');
      await yieldToEventLoop();
    }
  }

  report('saving');
  if (pending.length > 0) await upsertTracks(pending);

  // Covers are only ever added during a scan, so this is the one place the cache
  // can grow — and therefore the only place it needs trimming.
  if (parsed > 0) pruneArtworkCache();

  // Only reconcile deletions on a scan that ran to completion — a cancelled scan
  // has an incomplete id set and would delete tracks that still exist.
  if (!signal?.aborted) await deleteTracksMissingFrom(existingIds);

  return getAllTracks('dateAdded');
}

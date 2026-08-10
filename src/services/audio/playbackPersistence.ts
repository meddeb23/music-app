import { SETTINGS_KEYS, readSetting, writeSetting } from '../db/settingsRepository';
import { getTracksByIds } from '../db/trackRepository';
import type { Track } from '../../types/track';
import type { RepeatMode } from './queue';

/**
 * Saves and restores the playback session so reopening the app resumes where it
 * left off.
 *
 * Only track **ids** are stored, never whole tracks — the library is the source
 * of truth, and storing copies would let the queue drift out of sync with retagged
 * or renamed files.
 */

/** Bumped if the stored shape changes; anything older is discarded. */
const SCHEMA_VERSION = 2;

type PersistedPlayback = {
  version: number;
  /** Queue in natural order. */
  trackIds: string[];
  /** Indices into `trackIds`, in play order. */
  order: number[];
  orderIndex: number;
  /** Playback position in seconds. */
  position: number;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  /** Human-readable origin, e.g. "Album · Mezzanine". */
  source: string | null;
};

export type RestoredPlayback = {
  queue: Track[];
  order: number[];
  orderIndex: number;
  position: number;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  source: string | null;
};

export type PlaybackSnapshot = {
  queue: Track[];
  order: number[];
  orderIndex: number;
  position: number;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  source: string | null;
};

/** Never throws — a failed save just means playback won't resume next launch. */
export async function savePlayback(snapshot: PlaybackSnapshot): Promise<void> {
  try {
    const payload: PersistedPlayback = {
      version: SCHEMA_VERSION,
      trackIds: snapshot.queue.map((track) => track.id),
      order: snapshot.order,
      orderIndex: snapshot.orderIndex,
      position: snapshot.position,
      repeatMode: snapshot.repeatMode,
      shuffleEnabled: snapshot.shuffleEnabled,
      source: snapshot.source,
    };
    await writeSetting(SETTINGS_KEYS.playbackState, JSON.stringify(payload));
  } catch {
    // Ignored on purpose.
  }
}

function isRepeatMode(value: unknown): value is RepeatMode {
  return value === 'off' || value === 'all' || value === 'one';
}

/**
 * Reads back a saved session, or null when there's nothing usable.
 *
 * Tracks can disappear between launches — files get deleted, the library gets
 * rescanned. Missing ids are dropped and `order` is remapped onto the survivors
 * rather than discarding the whole queue, which would be a worse outcome for the
 * common case of one deleted file.
 */
export async function restorePlayback(): Promise<RestoredPlayback | null> {
  try {
    const raw = await readSetting(SETTINGS_KEYS.playbackState);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;

    const data = parsed as Partial<PersistedPlayback>;
    if (data.version !== SCHEMA_VERSION) return null;
    if (!Array.isArray(data.trackIds) || data.trackIds.length === 0) return null;
    if (!Array.isArray(data.order)) return null;

    const ids = data.trackIds.filter((id): id is string => typeof id === 'string');
    const found = await getTracksByIds(ids);
    if (found.size === 0) return null;

    // Keep surviving tracks in their original natural order, and build a map from
    // old natural index to new.
    const queue: Track[] = [];
    const indexMap = new Map<number, number>();
    ids.forEach((id, oldIndex) => {
      const track = found.get(id);
      if (!track) return;
      indexMap.set(oldIndex, queue.length);
      queue.push(track);
    });
    if (queue.length === 0) return null;

    const storedOrder = data.order.filter((index): index is number => typeof index === 'number');
    const order = storedOrder
      .filter((index) => indexMap.has(index))
      .map((index) => indexMap.get(index)!);

    // A queue with no valid order is still usable in natural order.
    const safeOrder = order.length > 0 ? order : queue.map((_, index) => index);

    // Follow the previously playing track to its new position; fall back to the
    // start if it's one of the ones that vanished.
    const storedIndex = typeof data.orderIndex === 'number' ? data.orderIndex : 0;
    const previousQueueIndex = storedOrder[storedIndex];
    const remapped =
      previousQueueIndex !== undefined && indexMap.has(previousQueueIndex)
        ? safeOrder.indexOf(indexMap.get(previousQueueIndex)!)
        : -1;

    return {
      queue,
      order: safeOrder,
      orderIndex: remapped >= 0 ? remapped : 0,
      // Only trust the position if the same track is still current.
      position: remapped >= 0 && typeof data.position === 'number' ? Math.max(data.position, 0) : 0,
      repeatMode: isRepeatMode(data.repeatMode) ? data.repeatMode : 'off',
      shuffleEnabled: data.shuffleEnabled === true,
      source: typeof data.source === 'string' ? data.source : null,
    };
  } catch {
    return null;
  }
}

/** Forgets the saved session. Used when the queue is cleared. */
export async function clearSavedPlayback(): Promise<void> {
  await writeSetting(SETTINGS_KEYS.playbackState, '');
}

import { useMemo, useSyncExternalStore } from 'react';

import {
  playerService,
  type PlayerState,
  type RepeatMode,
} from '../../services/audio/PlayerService';
import type { Track } from '../../types/track';

/**
 * Reads a slice of playback state.
 *
 * The selector **must** return a primitive or a reference-stable value.
 * `useSyncExternalStore` compares snapshots with `Object.is`, so a selector that
 * builds a fresh object or array on each call re-renders forever. Prefer the
 * named hooks below; reach for this only for a new primitive slice.
 */
export function usePlayerState<T>(selector: (state: PlayerState) => T): T {
  return useSyncExternalStore(playerService.subscribe, () => selector(playerService.getState()));
}

/**
 * The loaded track, or null. Reference-stable — the object only changes when a
 * different track is loaded, not on every position tick.
 */
export function useNowPlaying() {
  return usePlayerState((state) => state.track);
}

export function useIsPlaying(): boolean {
  return usePlayerState((state) => state.isPlaying);
}

export function useIsBuffering(): boolean {
  return usePlayerState((state) => state.isBuffering);
}

/** Playback position in seconds. Updates about twice a second while playing. */
export function usePlaybackPosition(): number {
  return usePlayerState((state) => state.position);
}

/** Track length in seconds. */
export function usePlaybackDuration(): number {
  return usePlayerState((state) => state.duration);
}

/**
 * Id of the loaded track, for list-row highlighting. Cheaper than
 * `useNowPlaying()` in a long list: rows re-render only when the id changes.
 */
export function useNowPlayingId(): string | null {
  return usePlayerState((state) => state.track?.id ?? null);
}

/**
 * Whether "next" will go anywhere. True under repeat-all even at the end of the
 * queue, since it wraps.
 */
export function useHasNext(): boolean {
  return usePlayerState(
    (state) =>
      state.order.length > 0 &&
      (state.repeatMode === 'all' || state.orderIndex < state.order.length - 1),
  );
}

/** Whether "previous" will change track rather than just restarting this one. */
export function useHasPrevious(): boolean {
  return usePlayerState(
    (state) => state.orderIndex > 0 || (state.repeatMode === 'all' && state.order.length > 1),
  );
}

export function usePlaybackError(): string | null {
  return usePlayerState((state) => state.error);
}

export function useRepeatMode(): RepeatMode {
  return usePlayerState((state) => state.repeatMode);
}

export function useShuffleEnabled(): boolean {
  return usePlayerState((state) => state.shuffleEnabled);
}

/** Where the current queue came from, for display. */
export function useQueueSource(): string | null {
  return usePlayerState((state) => state.source);
}

/** Number of entries in the play order. */
export function useQueueLength(): number {
  return usePlayerState((state) => state.order.length);
}

/** Position within the play order. */
export function useOrderIndex(): number {
  return usePlayerState((state) => state.orderIndex);
}

/**
 * The play order resolved to tracks, for the Up Next screen.
 *
 * Returns a fresh array, so unlike the other hooks it must not be used via
 * `usePlayerState` — it reads the store directly and memoises on the two
 * reference-stable inputs it depends on.
 */
export function useOrderedQueue(): Track[] {
  const queue = usePlayerState((state) => state.queue);
  const order = usePlayerState((state) => state.order);

  return useMemo(
    () => order.map((queueIndex) => queue[queueIndex]).filter((track): track is Track => Boolean(track)),
    [order, queue],
  );
}

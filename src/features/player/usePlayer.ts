import { useSyncExternalStore } from 'react';

import { playerService, type PlayerState } from '../../services/audio/PlayerService';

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

export function useHasNext(): boolean {
  return usePlayerState((state) => state.index >= 0 && state.index < state.queue.length - 1);
}

export function useHasPrevious(): boolean {
  return usePlayerState((state) => state.index > 0);
}

export function usePlaybackError(): string | null {
  return usePlayerState((state) => state.error);
}

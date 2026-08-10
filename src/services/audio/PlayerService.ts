import type { EventSubscription } from 'expo-modules-core';
import {
  createAudioPlayer,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import { Platform } from 'react-native';

import type { Track } from '../../types/track';

/**
 * The single source of truth for playback.
 *
 * ## Why one `AudioPlayer` and a JS-side queue
 *
 * expo-audio also ships `AudioPlaylist`, which manages a queue natively and
 * plays gaplessly. We don't use it: only `AudioPlayer` exposes
 * `setActiveForLockScreen`, and lock-screen / notification controls matter more
 * than native gapless. So the queue lives here in JS and we swap the player's
 * source with `replace()` on every track change.
 *
 * ## Why a service and not a hook
 *
 * Playback outlives any screen. `useAudioPlayer` releases its player when the
 * owning component unmounts, which would kill audio on navigation. This module
 * owns one long-lived player and exposes a subscribable store instead, so React
 * reads playback state without owning its lifecycle.
 */

export type PlayerState = {
  /** Tracks queued for playback, in play order. */
  queue: Track[];
  /** Index into `queue`, or -1 when nothing is loaded. */
  index: number;
  /** Convenience mirror of `queue[index]`. */
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  /** Playback position in seconds. */
  position: number;
  /** Track length in seconds. */
  duration: number;
  error: string | null;
};

const IDLE_STATE: PlayerState = {
  queue: [],
  index: -1,
  track: null,
  isPlaying: false,
  isBuffering: false,
  isLoaded: false,
  position: 0,
  duration: 0,
  error: null,
};

/**
 * "Previous" restarts the current track once you're this far into it, and only
 * jumps to the actual previous track before that. Matches what every other
 * music player does.
 */
const PREVIOUS_RESTART_THRESHOLD_SECONDS = 3;

/** How often the native side reports position. 500ms keeps the seek bar smooth
 * without flooding React with re-renders. */
const STATUS_UPDATE_INTERVAL_MS = 500;

class PlayerService {
  private player: AudioPlayer | null = null;
  private statusSubscription: EventSubscription | null = null;
  private initPromise: Promise<void> | null = null;

  private state: PlayerState = IDLE_STATE;
  private readonly listeners = new Set<() => void>();

  /**
   * Guards against `didJustFinish` arriving more than once for the same track,
   * which would skip two tracks ahead.
   */
  private isAdvancing = false;

  // ---------------------------------------------------------------- store API

  /** Subscribe to state changes. Returns an unsubscribe function. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /**
   * Current state. The returned object is reused until something actually
   * changes, so it's safe to compare by reference (`useSyncExternalStore`
   * relies on this).
   */
  readonly getState = (): PlayerState => this.state;

  private setState(patch: Partial<PlayerState>): void {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof PlayerState)[]) {
      if (!Object.is(this.state[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;

    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener();
  }

  // ------------------------------------------------------------------- set-up

  /**
   * Configures the audio session and creates the player. Safe to call repeatedly
   * — the work happens once and later callers await the same promise.
   */
  readonly init = (): Promise<void> => {
    this.initPromise ??= this.performInit();
    return this.initPromise;
  };

  private async performInit(): Promise<void> {
    await setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      // `doNotMix` is required for the OS to associate lock-screen controls with
      // this player — with any mixing mode the controls may not appear at all.
      interruptionMode: 'doNotMix',
      allowsRecording: false,
      shouldRouteThroughEarpiece: false,
    });

    if (Platform.OS === 'android') {
      // Android 13+ needs POST_NOTIFICATIONS before media controls can show in
      // the notification shade. Refusing it only costs the notification —
      // playback itself is unaffected — so a failure here is not fatal.
      try {
        await requestNotificationPermissionsAsync();
      } catch {
        // Ignored on purpose.
      }
    }

    const player = createAudioPlayer(null, { updateInterval: STATUS_UPDATE_INTERVAL_MS });
    this.statusSubscription = player.addListener('playbackStatusUpdate', this.handleStatus);
    this.player = player;
  }

  private readonly handleStatus = (status: AudioStatus): void => {
    this.setState({
      isPlaying: status.playing,
      isBuffering: status.isBuffering,
      isLoaded: status.isLoaded,
      position: status.currentTime,
      // Before the file is decoded the native duration is 0. Falling back to the
      // MediaStore duration gives the seek bar a correct scale immediately.
      duration: status.duration > 0 ? status.duration : (this.state.track?.duration ?? 0),
      error: status.error,
    });

    if (status.didJustFinish) this.handleTrackFinished();
  };

  // ------------------------------------------------------------------ actions

  /** Replaces the queue and starts playing at `startIndex`. */
  readonly playQueue = async (tracks: Track[], startIndex = 0): Promise<void> => {
    if (tracks.length === 0) return;
    await this.init();

    const index = Math.min(Math.max(startIndex, 0), tracks.length - 1);
    // Set the queue first — `loadIndex` reads it back out of state.
    this.setState({ queue: tracks, index });
    await this.loadIndex(index, true);
  };

  readonly play = async (): Promise<void> => {
    await this.init();
    this.player?.play();
  };

  readonly pause = (): void => {
    this.player?.pause();
  };

  readonly togglePlayPause = async (): Promise<void> => {
    if (this.state.isPlaying) {
      this.pause();
      return;
    }
    await this.play();
  };

  /**
   * Skips forward. Does nothing at the end of the queue — R3 makes this wrap
   * around when repeat-all is on.
   */
  readonly next = async (): Promise<void> => {
    const nextIndex = this.state.index + 1;
    if (nextIndex >= this.state.queue.length) return;
    await this.loadIndex(nextIndex, true);
  };

  /**
   * Restarts the current track, or moves back one if we're near its start.
   * At the very beginning of the queue it just restarts.
   */
  readonly previous = async (): Promise<void> => {
    if (this.state.position > PREVIOUS_RESTART_THRESHOLD_SECONDS) {
      await this.seekTo(0);
      return;
    }

    const previousIndex = this.state.index - 1;
    if (previousIndex < 0) {
      await this.seekTo(0);
      return;
    }
    await this.loadIndex(previousIndex, true);
  };

  /** Seeks to `seconds`, clamped into the track. */
  readonly seekTo = async (seconds: number): Promise<void> => {
    const player = this.player;
    if (!player) return;

    const limit = this.state.duration > 0 ? this.state.duration : Number.MAX_SAFE_INTEGER;
    const target = Math.min(Math.max(seconds, 0), limit);

    // Move the UI immediately; the next status tick would otherwise snap the
    // thumb back to the old position for up to half a second.
    this.setState({ position: target });
    await player.seekTo(target);
  };

  /** True when `next()` would do something. */
  readonly hasNext = (): boolean => this.state.index >= 0 && this.state.index < this.state.queue.length - 1;

  /** True when `previous()` would change track rather than just restart. */
  readonly hasPrevious = (): boolean => this.state.index > 0;

  // ----------------------------------------------------------------- internals

  private async loadIndex(index: number, autoPlay: boolean): Promise<void> {
    const player = this.player;
    const track = this.state.queue[index];

    if (!player || !track) {
      this.isAdvancing = false;
      return;
    }

    try {
      this.setState({
        index,
        track,
        position: 0,
        duration: track.duration,
        isLoaded: false,
        error: null,
      });

      player.replace({ uri: track.uri });
      this.publishLockScreenMetadata(track);
      if (autoPlay) player.play();
    } finally {
      this.isAdvancing = false;
    }
  }

  private handleTrackFinished(): void {
    if (this.isAdvancing) return;
    this.isAdvancing = true;

    const nextIndex = this.state.index + 1;
    if (nextIndex < this.state.queue.length) {
      void this.loadIndex(nextIndex, true);
      return;
    }

    // End of the queue. Park on the last track, rewound and paused, rather than
    // looping — R3 replaces this with proper repeat handling.
    this.player?.pause();
    void this.player?.seekTo(0);
    this.setState({ isPlaying: false, position: 0 });
    this.isAdvancing = false;
  }

  /**
   * Pushes now-playing info to the lock screen and notification shade.
   *
   * `artworkUrl` points at our on-disk cache. Undefined rather than null when
   * absent — the native side treats a missing key as "no artwork", where an
   * empty string would be a failed image load.
   */
  private publishLockScreenMetadata(track: Track): void {
    this.player?.setActiveForLockScreen(
      true,
      {
        title: track.title,
        artist: track.artist ?? undefined,
        albumTitle: track.album ?? undefined,
        artworkUrl: track.artworkUri ?? undefined,
      },
      { showSeekForward: false, showSeekBackward: false },
    );
  }

  /**
   * Tears everything down. Only needed by tests — in the app the service lives
   * as long as the process does.
   */
  readonly dispose = (): void => {
    this.statusSubscription?.remove();
    this.statusSubscription = null;
    this.player?.clearLockScreenControls();
    this.player?.remove();
    this.player = null;
    this.initPromise = null;
    this.state = IDLE_STATE;
    for (const listener of this.listeners) listener();
  };
}

/** App-wide playback singleton. */
export const playerService = new PlayerService();

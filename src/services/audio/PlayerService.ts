import type { EventSubscription } from 'expo-modules-core';
import {
  clearPreloadedSource,
  createAudioPlayer,
  preload,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import { Platform } from 'react-native';

import type { Track } from '../../types/track';
import { recordPlay } from '../db/playlistRepository';
import {
  clearSavedPlayback,
  restorePlayback,
  savePlayback,
} from './playbackPersistence';
import {
  buildInitialOrder,
  insertAfterCurrent,
  moveInOrder,
  nextOrderIndex,
  nextRepeatMode,
  previousOrderIndex,
  removeFromOrder,
  reorderPreservingCurrent,
  type RepeatMode,
} from './queue';

/**
 * The single source of truth for playback.
 *
 * ## Why one `AudioPlayer` and a JS-side queue
 *
 * expo-audio also ships `AudioPlaylist`, which manages a queue natively and
 * plays gaplessly. We don't use it: only `AudioPlayer` exposes
 * `setActiveForLockScreen`, and lock-screen / notification controls matter more
 * than native gapless. `preload()` gets us most of the way on gaplessness anyway.
 *
 * ## Why a service and not a hook
 *
 * Playback outlives any screen. `useAudioPlayer` releases its player when the
 * owning component unmounts, which would kill audio on navigation. This module
 * owns one long-lived player and exposes a subscribable store instead, so React
 * reads playback state without owning its lifecycle.
 *
 * ## Queue model
 *
 * See `queue.ts`. `queue` holds tracks in natural order; `order` holds indices
 * into it in play order; `orderIndex` is the position within `order`. All the
 * arithmetic lives in that module as pure functions.
 */

export type { RepeatMode } from './queue';

export type PlayerState = {
  /** Tracks in natural order — the order the user saw them listed in. */
  queue: Track[];
  /** Indices into `queue`, in play order. Shuffle permutes this. */
  order: number[];
  /** Position within `order`, or -1 when nothing is loaded. */
  orderIndex: number;
  /** Convenience mirror of `queue[order[orderIndex]]`. */
  track: Track | null;
  isPlaying: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  /** Playback position in seconds. */
  position: number;
  /** Track length in seconds. */
  duration: number;
  error: string | null;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  /** Where the queue came from, for display: "Album · Mezzanine". */
  source: string | null;
};

const IDLE_STATE: PlayerState = {
  queue: [],
  order: [],
  orderIndex: -1,
  track: null,
  isPlaying: false,
  isBuffering: false,
  isLoaded: false,
  position: 0,
  duration: 0,
  error: null,
  repeatMode: 'off',
  shuffleEnabled: false,
  source: null,
};

/**
 * "Previous" restarts the current track once you're this far into it, and only
 * jumps to the actual previous track before that. Matches what every other
 * music player does.
 */
const PREVIOUS_RESTART_THRESHOLD_SECONDS = 3;

/** How often the native side reports position. */
const STATUS_UPDATE_INTERVAL_MS = 500;

/**
 * Minimum gap between position writes. Status ticks arrive twice a second; saving
 * every one of them would hammer SQLite for no benefit, so position is persisted
 * on a slow cadence plus at every meaningful transition.
 */
const POSITION_SAVE_INTERVAL_MS = 5000;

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

  /** URI currently handed to `preload()`, so it can be released later. */
  private preloadedUri: string | null = null;

  private lastPositionSaveAt = 0;

  /** Set once a restore has been attempted, so it only happens on cold start. */
  private hasRestored = false;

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

  /** Resolves `queue[order[orderIndex]]`, or null when out of range. */
  private trackAt(orderIndex: number): Track | null {
    const queueIndex = this.state.order[orderIndex];
    if (queueIndex === undefined) return null;
    return this.state.queue[queueIndex] ?? null;
  }

  // ------------------------------------------------------------------- set-up

  /**
   * Configures the audio session, creates the player, and restores the previous
   * session. Safe to call repeatedly — the work happens once and later callers
   * await the same promise.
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

  /**
   * Reloads the queue, modes, and position from the last session, paused.
   *
   * Deliberately does not auto-play: reopening an app shouldn't start making
   * noise. Call once at startup, after `init`.
   */
  readonly restoreSession = async (): Promise<void> => {
    if (this.hasRestored) return;
    this.hasRestored = true;

    await this.init();
    // Don't clobber a queue the user started before restore finished.
    if (this.state.queue.length > 0) return;

    const restored = await restorePlayback();
    if (!restored || this.state.queue.length > 0) return;

    this.setState({
      queue: restored.queue,
      order: restored.order,
      orderIndex: restored.orderIndex,
      repeatMode: restored.repeatMode,
      shuffleEnabled: restored.shuffleEnabled,
      source: restored.source,
    });

    await this.loadCurrent({ autoPlay: false, startAt: restored.position });
  };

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

    if (status.didJustFinish) {
      this.advance({ manual: false });
      return;
    }

    this.maybeSavePosition();
  };

  // ------------------------------------------------------------------ actions

  /**
   * Replaces the queue and starts playing.
   *
   * `startIndex` is a natural index into `tracks`. With shuffle on, that track
   * still plays first and the rest are shuffled behind it.
   */
  readonly playQueue = async (
    tracks: Track[],
    startIndex = 0,
    options: { source?: string | null; shuffle?: boolean } = {},
  ): Promise<void> => {
    if (tracks.length === 0) return;
    await this.init();

    const shuffle = options.shuffle ?? this.state.shuffleEnabled;
    // `buildInitialOrder` derives the starting position by locating the requested
    // track inside the order, which is correct whether or not it was shuffled.
    const { order, orderIndex } = buildInitialOrder(tracks.length, startIndex, shuffle);

    this.setState({
      queue: tracks,
      order,
      orderIndex,
      shuffleEnabled: shuffle,
      source: options.source ?? null,
    });

    await this.loadCurrent({ autoPlay: true });
  };

  /** Plays a whole list in shuffled order, starting from a random track. */
  readonly shuffleAll = async (tracks: Track[], source?: string | null): Promise<void> => {
    if (tracks.length === 0) return;
    const start = Math.floor(Math.random() * tracks.length);
    await this.playQueue(tracks, start, { source: source ?? null, shuffle: true });
  };

  readonly play = async (): Promise<void> => {
    await this.init();
    this.player?.play();
  };

  readonly pause = (): void => {
    this.player?.pause();
    // Pausing is a natural checkpoint, and the likeliest moment before the app
    // gets backgrounded and killed.
    void this.persist();
  };

  readonly togglePlayPause = async (): Promise<void> => {
    if (this.state.isPlaying) {
      this.pause();
      return;
    }
    await this.play();
  };

  /** Skips forward. Honours repeat-all by wrapping; repeat-one does not trap it. */
  readonly next = async (): Promise<void> => {
    await this.advance({ manual: true });
  };

  /**
   * Restarts the current track, or moves back one if we're near its start.
   * Wraps to the end under repeat-all.
   */
  readonly previous = async (): Promise<void> => {
    if (this.state.position > PREVIOUS_RESTART_THRESHOLD_SECONDS) {
      await this.seekTo(0);
      return;
    }

    const target = previousOrderIndex(
      this.state.orderIndex,
      this.state.order.length,
      this.state.repeatMode,
    );
    if (target === null) {
      await this.seekTo(0);
      return;
    }

    this.setState({ orderIndex: target });
    await this.loadCurrent({ autoPlay: true });
  };

  /** Jumps to a specific entry in the play order (used by the Up Next list). */
  readonly jumpTo = async (orderIndex: number): Promise<void> => {
    if (orderIndex < 0 || orderIndex >= this.state.order.length) return;
    this.setState({ orderIndex });
    await this.loadCurrent({ autoPlay: true });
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
    void this.persist();
  };

  // -------------------------------------------------------------- queue edits

  /** Appends tracks to the end of the play order. */
  readonly addToQueue = async (tracks: Track[]): Promise<void> => {
    if (tracks.length === 0) return;

    // With nothing playing, "add to queue" is just "play this".
    if (this.state.queue.length === 0) {
      await this.playQueue(tracks, 0);
      return;
    }

    const queueLengthBefore = this.state.queue.length;
    const appended = Array.from({ length: tracks.length }, (_, i) => queueLengthBefore + i);

    this.setState({
      queue: [...this.state.queue, ...tracks],
      order: [...this.state.order, ...appended],
    });
    void this.persist();
  };

  /** Inserts tracks directly after the current one. */
  readonly playNext = async (tracks: Track[]): Promise<void> => {
    if (tracks.length === 0) return;

    if (this.state.queue.length === 0) {
      await this.playQueue(tracks, 0);
      return;
    }

    const queueLengthBefore = this.state.queue.length;
    this.setState({
      queue: [...this.state.queue, ...tracks],
      order: insertAfterCurrent(
        this.state.order,
        this.state.orderIndex,
        queueLengthBefore,
        tracks.length,
      ),
    });

    // The next track changed, so the preloaded one is now wrong.
    this.updatePreload();
    void this.persist();
  };

  /**
   * Removes an entry from the play order.
   *
   * Removing the *currently playing* entry loads whatever slid into its place,
   * preserving whether we were playing.
   */
  readonly removeFromQueue = async (orderIndex: number): Promise<void> => {
    const wasCurrent = orderIndex === this.state.orderIndex;
    const wasPlaying = this.state.isPlaying;

    const { order, orderIndex: nextIndex } = removeFromOrder(
      this.state.order,
      this.state.orderIndex,
      orderIndex,
    );
    if (order === this.state.order) return;

    if (order.length === 0) {
      await this.clearQueue();
      return;
    }

    this.setState({ order, orderIndex: nextIndex });

    if (wasCurrent) {
      await this.loadCurrent({ autoPlay: wasPlaying });
    } else {
      this.updatePreload();
      void this.persist();
    }
  };

  /** Reorders the play order, keeping the current track current. */
  readonly moveInQueue = (from: number, to: number): void => {
    const { order, orderIndex } = moveInOrder(this.state.order, this.state.orderIndex, from, to);
    if (order === this.state.order) return;

    this.setState({ order, orderIndex });
    this.updatePreload();
    void this.persist();
  };

  /** Stops playback and empties the queue. */
  readonly clearQueue = async (): Promise<void> => {
    this.player?.pause();
    this.releasePreload();
    this.player?.clearLockScreenControls();

    this.setState({
      queue: [],
      order: [],
      orderIndex: -1,
      track: null,
      isPlaying: false,
      isLoaded: false,
      position: 0,
      duration: 0,
      error: null,
      source: null,
    });

    await clearSavedPlayback();
  };

  // ------------------------------------------------------------------- modes

  /** Cycles repeat off → all → one → off. */
  readonly cycleRepeatMode = (): void => {
    this.setState({ repeatMode: nextRepeatMode(this.state.repeatMode) });
    void this.persist();
  };

  readonly setRepeatMode = (mode: RepeatMode): void => {
    this.setState({ repeatMode: mode });
    void this.persist();
  };

  /**
   * Turns shuffle on or off, rebuilding the play order around whatever is
   * currently playing so the music doesn't jump.
   */
  readonly setShuffle = (enabled: boolean): void => {
    if (enabled === this.state.shuffleEnabled) return;

    const currentQueueIndex = this.state.order[this.state.orderIndex] ?? 0;
    const { order, orderIndex } = reorderPreservingCurrent(
      this.state.queue.length,
      currentQueueIndex,
      enabled,
    );

    this.setState({ shuffleEnabled: enabled, order, orderIndex });
    this.updatePreload();
    void this.persist();
  };

  readonly toggleShuffle = (): void => {
    this.setShuffle(!this.state.shuffleEnabled);
  };

  // ----------------------------------------------------------------- internals

  /**
   * Moves to the next entry and plays it, or stops at the end of the queue.
   *
   * `manual` separates a user pressing next from a track ending — see
   * `nextOrderIndex`.
   */
  private async advance({ manual }: { manual: boolean }): Promise<void> {
    if (!manual) {
      if (this.isAdvancing) return;
      this.isAdvancing = true;
    }

    try {
      const target = nextOrderIndex(
        this.state.orderIndex,
        this.state.order.length,
        this.state.repeatMode,
        manual,
      );

      if (target === null) {
        // End of the queue. Park on the last track, rewound and paused.
        this.player?.pause();
        await this.player?.seekTo(0);
        this.setState({ isPlaying: false, position: 0 });
        void this.persist();
        return;
      }

      // Repeat-one on auto-advance returns the same index; replay it from the top
      // rather than reloading the source.
      if (target === this.state.orderIndex && !manual) {
        await this.player?.seekTo(0);
        this.player?.play();
        return;
      }

      this.setState({ orderIndex: target });
      await this.loadCurrent({ autoPlay: true });
    } finally {
      this.isAdvancing = false;
    }
  }

  /**
   * Loads whatever `orderIndex` points at into the player.
   *
   * `startAt` is used by session restore to resume mid-track.
   */
  private async loadCurrent({
    autoPlay,
    startAt = 0,
  }: {
    autoPlay: boolean;
    startAt?: number;
  }): Promise<void> {
    const player = this.player;
    const track = this.trackAt(this.state.orderIndex);

    if (!player || !track) return;

    this.setState({
      track,
      position: startAt,
      duration: track.duration,
      isLoaded: false,
      error: null,
    });

    player.replace({ uri: track.uri });
    this.publishLockScreenMetadata(track);

    // Counted when playback *starts*, not when it finishes: a skipped track still
    // says something about what the user reaches for. Only for real playback, so
    // restoring a session paused at launch doesn't inflate the count.
    if (autoPlay) void recordPlay(track.id);

    if (startAt > 0) {
      // Seeking straight after `replace` is safe: expo-audio queues the seek
      // against the new source.
      await player.seekTo(startAt);
    }
    if (autoPlay) player.play();

    this.updatePreload();
    void this.persist();
  }

  /**
   * Asks the native side to buffer whatever plays next, which is what makes the
   * transition between tracks near-instant instead of a visible gap.
   *
   * Only ever one track ahead — preloading more would hold buffers for audio the
   * user may never reach.
   */
  private updatePreload(): void {
    const target = nextOrderIndex(
      this.state.orderIndex,
      this.state.order.length,
      this.state.repeatMode,
      false,
    );

    // Repeat-one replays the current source, so there's nothing new to fetch.
    const nextTrack =
      target === null || target === this.state.orderIndex ? null : this.trackAt(target);

    if (nextTrack?.uri === this.preloadedUri) return;

    this.releasePreload();
    if (!nextTrack) return;

    this.preloadedUri = nextTrack.uri;
    // Fire-and-forget: a failed preload only costs us the head start.
    void preload({ uri: nextTrack.uri }).catch(() => {
      this.preloadedUri = null;
    });
  }

  private releasePreload(): void {
    const uri = this.preloadedUri;
    this.preloadedUri = null;
    if (!uri) return;
    void clearPreloadedSource({ uri }).catch(() => {
      // Already consumed or never registered.
    });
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

  /** Writes the session out. Called at every meaningful transition. */
  private async persist(): Promise<void> {
    this.lastPositionSaveAt = Date.now();
    await savePlayback({
      queue: this.state.queue,
      order: this.state.order,
      orderIndex: this.state.orderIndex,
      position: this.state.position,
      repeatMode: this.state.repeatMode,
      shuffleEnabled: this.state.shuffleEnabled,
      source: this.state.source,
    });
  }

  /** Throttled position write, driven by status ticks. */
  private maybeSavePosition(): void {
    if (!this.state.isPlaying || this.state.queue.length === 0) return;

    const now = Date.now();
    if (now - this.lastPositionSaveAt < POSITION_SAVE_INTERVAL_MS) return;
    void this.persist();
  }

  /**
   * Tears everything down. Only needed by tests — in the app the service lives
   * as long as the process does.
   */
  readonly dispose = (): void => {
    this.statusSubscription?.remove();
    this.statusSubscription = null;
    this.releasePreload();
    this.player?.clearLockScreenControls();
    this.player?.remove();
    this.player = null;
    this.initPromise = null;
    this.hasRestored = false;
    this.state = IDLE_STATE;
    for (const listener of this.listeners) listener();
  };
}

/** App-wide playback singleton. */
export const playerService = new PlayerService();

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { getAlbums, getAllTracks, getArtists } from '../../services/db/trackRepository';
import {
  canScan,
  checkMediaAccess,
  requestMediaAccess,
  type MediaAccess,
} from '../../services/library/permissions';
import { scanLibrary, type ScanProgress } from '../../services/library/scanner';
import type { Album, Artist, Track, TrackSort } from '../../types/track';

/**
 * - `checking`         — reading the current permission state
 * - `needs-permission` — we can't scan until the user allows it
 * - `scanning`         — first scan in progress, nothing to show yet
 * - `ready`            — `tracks` is populated (possibly empty)
 * - `error`            — the scan threw; `error` explains
 */
export type LibraryStatus = 'checking' | 'needs-permission' | 'scanning' | 'ready' | 'error';

type LibraryContextValue = {
  status: LibraryStatus;
  access: MediaAccess;
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
  sort: TrackSort;
  setSort: (sort: TrackSort) => void;
  /** Live counters during a scan, or null when not scanning. */
  progress: ScanProgress | null;
  /** True during a rescan that already has results on screen (pull-to-refresh). */
  isRefreshing: boolean;
  error: string | null;
  /** Prompts for permission, then scans if it was granted. */
  requestAccess: () => Promise<void>;
  /** Re-reads the device, skipping files that haven't changed. */
  rescan: () => Promise<void>;
  /** Re-reads every file's tags, ignoring the incremental skip. */
  forceRescan: () => Promise<void>;
};

const LibraryContext = createContext<LibraryContextValue | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<LibraryStatus>('checking');
  const [access, setAccess] = useState<MediaAccess>('unknown');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [albums, setAlbums] = useState<Album[]>([]);
  const [artists, setArtists] = useState<Artist[]>([]);
  const [sort, setSortState] = useState<TrackSort>('title');
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** Aborts an in-flight scan when the provider unmounts. */
  const abortRef = useRef<AbortController | null>(null);
  /** Guards against two scans overlapping (e.g. mount + pull-to-refresh). */
  const isScanningRef = useRef(false);

  /** Re-reads the derived album/artist groupings after tracks change. */
  const refreshGroupings = useCallback(async () => {
    const [nextAlbums, nextArtists] = await Promise.all([getAlbums(), getArtists()]);
    setAlbums(nextAlbums);
    setArtists(nextArtists);
  }, []);

  const runScan = useCallback(
    async ({ isRefresh, force }: { isRefresh: boolean; force?: boolean }) => {
      if (isScanningRef.current) return;
      isScanningRef.current = true;

      const controller = new AbortController();
      abortRef.current?.abort();
      abortRef.current = controller;

      if (isRefresh) setIsRefreshing(true);
      else setStatus('scanning');
      setError(null);
      setProgress(null);

      try {
        await scanLibrary({
          signal: controller.signal,
          onProgress: setProgress,
          force,
        });

        if (controller.signal.aborted) return;

        // Read back in the user's chosen order rather than using the scan's
        // return value, which is always date-added.
        setTracks(await getAllTracks(sort));
        await refreshGroupings();
        setStatus('ready');
      } catch (cause) {
        if (controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : 'Could not read music from this device.');
        setStatus('error');
      } finally {
        isScanningRef.current = false;
        if (!controller.signal.aborted) {
          setProgress(null);
          setIsRefreshing(false);
        }
      }
    },
    [refreshGroupings, sort],
  );

  // On mount: show anything already in the database immediately, then check
  // permission and scan. A returning user sees their library without waiting.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const cached = await getAllTracks('title');
        if (cancelled) return;
        if (cached.length > 0) {
          setTracks(cached);
          await refreshGroupings();
          if (!cancelled) setStatus('ready');
        }

        const current = await checkMediaAccess();
        if (cancelled) return;
        setAccess(current);

        if (canScan(current)) {
          await runScan({ isRefresh: cached.length > 0 });
        } else if (cached.length === 0) {
          setStatus('needs-permission');
        }
      } catch (cause) {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : 'Could not open the music library.');
        setStatus('error');
      }
    })();

    return () => {
      cancelled = true;
      abortRef.current?.abort();
    };
    // Deliberately mount-only: re-running this on `sort` change would rescan the
    // whole device just to reorder a list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setSort = useCallback((next: TrackSort) => {
    setSortState(next);
    // Reordering is a database read, not a rescan.
    void (async () => {
      try {
        setTracks(await getAllTracks(next));
      } catch {
        // Keep the current order if the read fails.
      }
    })();
  }, []);

  const requestAccess = useCallback(async () => {
    // Guarded because this runs from an onPress via `void requestAccess()`, where
    // a rejection would otherwise surface as an unhandled promise rejection.
    try {
      const granted = await requestMediaAccess();
      setAccess(granted);

      if (canScan(granted)) await runScan({ isRefresh: false });
      else setStatus('needs-permission');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not request media permissions.');
      setStatus('error');
    }
  }, [runScan]);

  const rescanWith = useCallback(
    async (force: boolean) => {
      try {
        // Permission can be revoked from Settings while the app is backgrounded,
        // so re-check rather than trusting the state we cached at mount.
        const current = await checkMediaAccess();
        setAccess(current);

        if (!canScan(current)) {
          setStatus('needs-permission');
          return;
        }
        await runScan({ isRefresh: tracks.length > 0, force });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not check media permissions.');
        setStatus('error');
      }
    },
    [runScan, tracks.length],
  );

  const rescan = useCallback(() => rescanWith(false), [rescanWith]);
  const forceRescan = useCallback(() => rescanWith(true), [rescanWith]);

  const value = useMemo<LibraryContextValue>(
    () => ({
      status,
      access,
      tracks,
      albums,
      artists,
      sort,
      setSort,
      progress,
      isRefreshing,
      error,
      requestAccess,
      rescan,
      forceRescan,
    }),
    [
      status,
      access,
      tracks,
      albums,
      artists,
      sort,
      setSort,
      progress,
      isRefreshing,
      error,
      requestAccess,
      rescan,
      forceRescan,
    ],
  );

  return <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>;
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext);
  if (!context) throw new Error('useLibrary must be used inside a LibraryProvider.');
  return context;
}

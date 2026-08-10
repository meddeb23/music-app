import { useEffect, useMemo, useRef, useState } from 'react';

import { getFolderStats } from '../../services/db/folderRepository';
import { getPlaylists } from '../../services/db/playlistRepository';
import { countMatchingTracks, searchTracks } from '../../services/db/searchRepository';
import { getAlbums, getArtists } from '../../services/db/trackRepository';
import type { Album, Artist, Playlist, Track } from '../../types/track';
import { folderName } from '../../utils/path';
import { matchRank, normalizeForSearch, queryTerms } from '../../utils/search';

/**
 * Searches songs, albums, artists, playlists, and folders.
 *
 * Only tracks go through SQL — they're the one collection big enough to need an
 * index. The rest number in the tens or hundreds, so they're loaded once and
 * filtered in JS, which reuses the *same* matching and ranking functions rather
 * than trying to reimplement accent folding in SQLite.
 */

/** How many of each kind to show. Tracks get more room; they're what people want. */
const TRACK_LIMIT = 50;
const GROUP_LIMIT = 12;

/** Debounce, in ms. Long enough to skip most intermediate keystrokes. */
const DEBOUNCE_MS = 180;

export type FolderResult = {
  path: string;
  name: string;
  trackCount: number;
};

export type SearchResults = {
  tracks: Track[];
  /** Total track matches, which may exceed `tracks.length`. */
  trackTotal: number;
  albums: Album[];
  artists: Artist[];
  playlists: Playlist[];
  folders: FolderResult[];
};

const EMPTY: SearchResults = {
  tracks: [],
  trackTotal: 0,
  albums: [],
  artists: [],
  playlists: [],
  folders: [],
};

export function isEmptyResults(results: SearchResults): boolean {
  return (
    results.tracks.length === 0 &&
    results.albums.length === 0 &&
    results.artists.length === 0 &&
    results.playlists.length === 0 &&
    results.folders.length === 0
  );
}

/**
 * The small collections, loaded once per search session.
 *
 * Re-fetching these on every keystroke would mean four queries per character;
 * they change only on a rescan or a playlist edit, so once on mount is enough.
 */
type Corpus = {
  albums: { album: Album; haystack: string }[];
  artists: { artist: Artist; haystack: string }[];
  playlists: { playlist: Playlist; haystack: string }[];
  folders: { folder: FolderResult; haystack: string }[];
};

const EMPTY_CORPUS: Corpus = { albums: [], artists: [], playlists: [], folders: [] };

export function useSearch(query: string): { results: SearchResults; isSearching: boolean } {
  const [corpus, setCorpus] = useState<Corpus>(EMPTY_CORPUS);
  const [trackResults, setTrackResults] = useState<{ tracks: Track[]; total: number }>({
    tracks: [],
    total: 0,
  });
  const [isSearching, setIsSearching] = useState(false);

  /** Increments per query so a slow response can't overwrite a newer one. */
  const requestId = useRef(0);

  // Load the small collections once, pre-normalising each haystack so the
  // per-keystroke work is pure string matching.
  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const [albums, artists, playlists, folders] = await Promise.all([
          getAlbums(),
          getArtists(),
          getPlaylists(),
          getFolderStats(),
        ]);
        if (cancelled) return;

        setCorpus({
          albums: albums.map((album) => ({
            album,
            haystack: normalizeForSearch(`${album.title} ${album.artist ?? ''}`),
          })),
          artists: artists.map((artist) => ({
            artist,
            haystack: normalizeForSearch(artist.name),
          })),
          playlists: playlists.map((playlist) => ({
            playlist,
            haystack: normalizeForSearch(`${playlist.name} ${playlist.description ?? ''}`),
          })),
          folders: folders.map((stat) => ({
            folder: {
              path: stat.path,
              name: folderName(stat.path),
              trackCount: stat.trackCount,
            },
            // Match on the whole path, so "live" finds /Music/Live even when
            // searching by a parent folder's name.
            haystack: normalizeForSearch(stat.path),
          })),
        });
      } catch {
        if (!cancelled) setCorpus(EMPTY_CORPUS);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const terms = useMemo(() => queryTerms(query), [query]);
  const termsKey = terms.join(' ');

  /*
   * Debounced track query.
   *
   * The empty-query case deliberately returns without touching state: clearing
   * results is *derived* below rather than stored, since a synchronous setState
   * inside an effect cascades renders. Stale `trackResults` are simply never read
   * when there are no terms.
   */
  useEffect(() => {
    if (terms.length === 0) return;

    const id = requestId.current + 1;
    requestId.current = id;

    const timer = setTimeout(() => {
      // Flagged here rather than in the effect body: nothing is actually being
      // searched during the debounce window, so a spinner shouldn't flicker on
      // every keystroke — and a synchronous setState in an effect cascades renders.
      setIsSearching(true);

      void (async () => {
        try {
          const [tracks, total] = await Promise.all([
            searchTracks(terms, TRACK_LIMIT),
            countMatchingTracks(terms),
          ]);
          // Drop the response if a newer query has started since.
          if (requestId.current !== id) return;
          setTrackResults({ tracks, total });
        } catch {
          if (requestId.current === id) setTrackResults({ tracks: [], total: 0 });
        } finally {
          if (requestId.current === id) setIsSearching(false);
        }
      })();
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
    // `termsKey` rather than `terms` — a new array with identical contents
    // shouldn't re-run the query.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [termsKey]);

  /** The small collections match synchronously, so they feel instant while typing. */
  const results = useMemo<SearchResults>(() => {
    if (terms.length === 0) return EMPTY;

    const rank = <T,>(entries: { haystack: string }[], pick: (index: number) => T): T[] =>
      entries
        .map((entry, index) => ({ index, score: matchRank(entry.haystack, terms) }))
        .filter((entry) => entry.score !== Infinity)
        .sort((a, b) => a.score - b.score)
        .slice(0, GROUP_LIMIT)
        .map((entry) => pick(entry.index));

    return {
      tracks: trackResults.tracks,
      trackTotal: trackResults.total,
      albums: rank(corpus.albums, (index) => corpus.albums[index]!.album),
      artists: rank(corpus.artists, (index) => corpus.artists[index]!.artist),
      playlists: rank(corpus.playlists, (index) => corpus.playlists[index]!.playlist),
      folders: rank(corpus.folders, (index) => corpus.folders[index]!.folder),
    };
  }, [corpus, terms, trackResults]);

  // Derived, so a query cleared mid-flight reports "not searching" without the
  // in-flight request having to reset anything.
  return { results, isSearching: terms.length > 0 && isSearching };
}

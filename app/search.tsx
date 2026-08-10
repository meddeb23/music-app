import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackRow } from '../src/features/library/TrackRow';
import { TrackActionsSheet } from '../src/features/player/TrackActionsSheet';
import { useIsPlaying, useNowPlayingId } from '../src/features/player/usePlayer';
import { AddToPlaylistSheet } from '../src/features/playlists/AddToPlaylistSheet';
import {
  clearRecentSearches,
  readRecentSearches,
  recordRecentSearch,
} from '../src/features/search/recentSearches';
import { isEmptyResults, useSearch, type FolderResult } from '../src/features/search/useSearch';
import { playerService } from '../src/services/audio/PlayerService';
import { UNKNOWN_ARTIST, type Album, type Artist, type Playlist, type Track } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { displayPath } from '../src/utils/path';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [query, setQuery] = useState('');
  const [recents, setRecents] = useState<string[]>([]);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [playlistTargets, setPlaylistTargets] = useState<Track[] | null>(null);

  const { results, isSearching } = useSearch(query);
  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const stored = await readRecentSearches();
      if (!cancelled) setRecents(stored);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Recorded when a result is used, not on every keystroke — the history should
   * hold searches that went somewhere, not every prefix typed along the way.
   */
  const remember = useCallback((value: string) => {
    void (async () => {
      setRecents(await recordRecentSearch(value));
    })();
  }, []);

  const playTrack = useCallback(
    (track: Track) => {
      remember(query);
      const index = results.tracks.findIndex((candidate) => candidate.id === track.id);
      // The queue is the matching set, so next/previous walk the results.
      void playerService.playQueue(results.tracks, index < 0 ? 0 : index, {
        source: `Search · ${query.trim()}`,
      });
    },
    [query, remember, results.tracks],
  );

  const go = useCallback(
    (action: () => void) => {
      remember(query);
      action();
    },
    [query, remember],
  );

  const trimmed = query.trim();
  const hasQuery = trimmed.length > 0;
  const noResults = hasQuery && !isSearching && isEmptyResults(results);

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.searchBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={24} color={theme.colors.onSurface} />
        </Pressable>

        <View style={styles.inputWrap}>
          <Ionicons name="search" size={18} color={theme.colors.onSurfaceVariant} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Songs, albums, artists, folders…"
            placeholderTextColor={theme.colors.onSurfaceFaint}
            style={styles.input}
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            onSubmitEditing={() => hasQuery && remember(query)}
            accessibilityLabel="Search your library"
          />
          {hasQuery ? (
            <Pressable
              onPress={() => setQuery('')}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={theme.colors.onSurfaceVariant} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + theme.spacing.xl,
        }}
      >
        {!hasQuery ? (
          <RecentSearches
            recents={recents}
            onPick={setQuery}
            onClear={() => {
              void clearRecentSearches();
              setRecents([]);
            }}
          />
        ) : noResults ? (
          <View style={styles.empty}>
            <Ionicons
              name="search-outline"
              size={32}
              color={theme.colors.onSurfaceVariant}
            />
            <Text style={styles.emptyTitle}>No matches for “{trimmed}”</Text>
            <Text style={styles.emptyMessage}>
              Try fewer words, or check the spelling. Accents don&apos;t matter — “beyonce”
              finds “Beyoncé”.
            </Text>
          </View>
        ) : (
          <>
            {results.artists.length > 0 ? (
              <Section title="Artists" count={results.artists.length}>
                {results.artists.map((artist) => (
                  <ArtistResult
                    key={artist.name}
                    artist={artist}
                    onPress={() =>
                      go(() =>
                        router.push({ pathname: '/artist', params: { name: artist.name } }),
                      )
                    }
                  />
                ))}
              </Section>
            ) : null}

            {results.albums.length > 0 ? (
              <Section title="Albums" count={results.albums.length}>
                {results.albums.map((album) => (
                  <AlbumResult
                    key={album.key}
                    album={album}
                    onPress={() =>
                      go(() =>
                        router.push({
                          pathname: '/album',
                          params: {
                            title: album.title,
                            artist: album.artist ?? UNKNOWN_ARTIST,
                          },
                        }),
                      )
                    }
                  />
                ))}
              </Section>
            ) : null}

            {results.playlists.length > 0 ? (
              <Section title="Playlists" count={results.playlists.length}>
                {results.playlists.map((playlist) => (
                  <PlaylistResult
                    key={playlist.id}
                    playlist={playlist}
                    onPress={() =>
                      go(() =>
                        router.push({
                          pathname: '/playlist',
                          params: { id: String(playlist.id) },
                        }),
                      )
                    }
                  />
                ))}
              </Section>
            ) : null}

            {results.folders.length > 0 ? (
              <Section title="Folders" count={results.folders.length}>
                {results.folders.map((folder) => (
                  <FolderResultRow
                    key={folder.path}
                    folder={folder}
                    onPress={() =>
                      go(() =>
                        router.push({ pathname: '/folder', params: { path: folder.path } }),
                      )
                    }
                  />
                ))}
              </Section>
            ) : null}

            {results.tracks.length > 0 ? (
              <Section
                title="Songs"
                count={results.trackTotal}
                // Say so when the list is capped, rather than silently truncating.
                note={
                  results.trackTotal > results.tracks.length
                    ? `showing first ${results.tracks.length}`
                    : undefined
                }
              >
                {results.tracks.map((track) => (
                  <TrackRow
                    key={track.id}
                    track={track}
                    isCurrent={track.id === currentTrackId}
                    isPlaying={isPlaying}
                    onPress={playTrack}
                    onLongPress={setActionTrack}
                  />
                ))}
              </Section>
            ) : null}

            {isSearching && results.tracks.length === 0 ? (
              <View style={styles.searching}>
                <ActivityIndicator color={theme.colors.primary} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <TrackActionsSheet
        track={actionTrack}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(track) => setPlaylistTargets([track])}
      />

      <AddToPlaylistSheet tracks={playlistTargets} onClose={() => setPlaylistTargets(null)} />
    </View>
  );
}

function Section({
  title,
  count,
  note,
  children,
}: {
  title: string;
  count: number;
  note?: string;
  children: React.ReactNode;
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionCount}>{note ? `${count} · ${note}` : count}</Text>
      </View>
      {children}
    </View>
  );
}

function ArtistResult({ artist, onPress }: { artist: Artist; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${artist.name}, artist`}
    >
      <Artwork size={44} uri={artist.artworkUri} seed={artist.name} circular />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {artist.name}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          {artist.trackCount} {artist.trackCount === 1 ? 'track' : 'tracks'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceFaint} />
    </Pressable>
  );
}

function AlbumResult({ album, onPress }: { album: Album; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${album.title} by ${album.artist ?? UNKNOWN_ARTIST}, album`}
    >
      <Artwork size={44} uri={album.artworkUri} seed={album.key} />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {album.title}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          {album.artist ?? UNKNOWN_ARTIST} · {album.trackCount}{' '}
          {album.trackCount === 1 ? 'track' : 'tracks'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceFaint} />
    </Pressable>
  );
}

function PlaylistResult({ playlist, onPress }: { playlist: Playlist; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${playlist.name}, playlist`}
    >
      <Artwork size={44} uri={playlist.artworkUri} seed={`playlist:${playlist.id}`} />
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {playlist.name}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          Playlist · {playlist.trackCount}{' '}
          {playlist.trackCount === 1 ? 'track' : 'tracks'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceFaint} />
    </Pressable>
  );
}

function FolderResultRow({ folder, onPress }: { folder: FolderResult; onPress: () => void }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${folder.name}, folder`}
    >
      <View style={styles.folderIcon}>
        <Ionicons name="folder" size={20} color={theme.colors.onPrimaryContainer} />
      </View>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={styles.rowTitle}>
          {folder.name}
        </Text>
        <Text numberOfLines={1} style={styles.rowMeta}>
          {displayPath(folder.path)}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={theme.colors.onSurfaceFaint} />
    </Pressable>
  );
}

function RecentSearches({
  recents,
  onPick,
  onClear,
}: {
  recents: string[];
  onPick: (query: string) => void;
  onClear: () => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  if (recents.length === 0) {
    return (
      <View style={styles.empty}>
        <Ionicons name="search-outline" size={32} color={theme.colors.onSurfaceVariant} />
        <Text style={styles.emptyTitle}>Search your library</Text>
        <Text style={styles.emptyMessage}>
          Songs, albums, artists, playlists, and folders. Several words narrow the
          search rather than needing to match exactly.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Recent</Text>
        <Pressable onPress={onClear} hitSlop={8} accessibilityRole="button">
          <Text style={styles.clearLabel}>Clear</Text>
        </Pressable>
      </View>

      {recents.map((entry) => (
        <Pressable
          key={entry}
          onPress={() => onPick(entry)}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
          accessibilityRole="button"
          accessibilityLabel={`Search again for ${entry}`}
        >
          <View style={styles.recentIcon}>
            <Ionicons name="time-outline" size={18} color={theme.colors.onSurfaceVariant} />
          </View>
          <Text numberOfLines={1} style={[styles.rowTitle, styles.rowText]}>
            {entry}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    searchBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    inputWrap: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      height: 48,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.surfaceContainerHigh,
    },
    input: {
      flex: 1,
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
      // Android centres text oddly in a fixed-height row without this.
      paddingVertical: 0,
    },
    section: {
      paddingBottom: theme.spacing.md,
    },
    sectionHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing.xs,
    },
    sectionTitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 1.2,
    },
    sectionCount: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceFaint,
    },
    clearLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.primary,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.sm,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    rowTitle: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    rowMeta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    folderIcon: {
      width: 44,
      height: 44,
      borderRadius: theme.shape.medium,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
    },
    recentIcon: {
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    empty: {
      alignItems: 'center',
      paddingHorizontal: theme.spacing.xxl,
      paddingTop: theme.spacing.xxl * 2,
      gap: theme.spacing.sm,
    },
    emptyTitle: {
      ...theme.typescale.titleMedium,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    emptyMessage: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    searching: {
      paddingTop: theme.spacing.xxl,
      alignItems: 'center',
    },
  });

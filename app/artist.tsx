import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackRow } from '../src/features/library/TrackRow';
import { TrackActionsSheet } from '../src/features/player/TrackActionsSheet';
import { AddToPlaylistSheet } from '../src/features/playlists/AddToPlaylistSheet';
import { useIsPlaying, useNowPlayingId } from '../src/features/player/usePlayer';
import { playerService } from '../src/services/audio/PlayerService';
import { getArtistTracks } from '../src/services/db/trackRepository';
import { UNKNOWN_ALBUM, UNKNOWN_ARTIST, type Track } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { StateView } from '../src/ui/components/StateView';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';

const ARTWORK_SIZE = 128;

/** A section header row, or a track row. Lets one FlatList render both. */
type Row =
  | { kind: 'album'; key: string; title: string; artworkUri: string | null }
  | { kind: 'track'; key: string; track: Track };

export default function ArtistScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ name?: string }>();
  const name = params.name ?? UNKNOWN_ARTIST;

  const [tracks, setTracks] = useState<Track[] | null>(null);
  /** Track whose long-press menu is open, or null. */
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  /** Tracks queued for the playlist picker, or null when it's closed. */
  const [playlistTargets, setPlaylistTargets] = useState<Track[] | null>(null);
  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      try {
        const rows = await getArtistTracks(name);
        if (!cancelled) setTracks(rows);
      } catch {
        if (!cancelled) setTracks([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [name]);

  /**
   * Flattens the artist's tracks into album-grouped rows. The query already
   * orders by album then disc/track, so a header goes in wherever the album
   * changes.
   */
  const rows = useMemo<Row[]>(() => {
    if (!tracks) return [];

    const output: Row[] = [];
    let currentAlbum: string | null = null;

    for (const track of tracks) {
      const album = track.album ?? UNKNOWN_ALBUM;
      if (album !== currentAlbum) {
        currentAlbum = album;
        output.push({
          kind: 'album',
          key: `album:${album}`,
          title: album,
          artworkUri: track.artworkUri,
        });
      }
      output.push({ kind: 'track', key: track.id, track });
    }

    return output;
  }, [tracks]);

  const source = `Artist · ${name}`;

  const handleTrackPress = useCallback(
    (track: Track) => {
      if (!tracks) return;
      const index = tracks.findIndex((candidate) => candidate.id === track.id);
      void playerService.playQueue(tracks, index < 0 ? 0 : index, { source });
    },
    [source, tracks],
  );

  const playAll = useCallback(() => {
    if (tracks && tracks.length > 0) {
      void playerService.playQueue(tracks, 0, { source, shuffle: false });
    }
  }, [source, tracks]);

  const shuffleArtist = useCallback(() => {
    if (tracks && tracks.length > 0) void playerService.shuffleAll(tracks, source);
  }, [source, tracks]);

  const albumCount = rows.filter((row) => row.kind === 'album').length;
  const artworkUri = tracks?.find((track) => track.artworkUri)?.artworkUri ?? null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={26} color={theme.colors.onSurface} />
        </Pressable>
      </View>

      {tracks === null ? (
        <View style={styles.centred}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : tracks.length === 0 ? (
        <StateView
          icon="person-outline"
          title="Artist not found"
          message="These tracks may have been removed since the last scan."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) =>
            item.kind === 'album' ? (
              <View style={styles.albumHeader}>
                <Artwork size={38} uri={item.artworkUri} seed={item.title} />
                <Text style={styles.albumTitle} numberOfLines={1}>
                  {item.title}
                </Text>
              </View>
            ) : (
              <TrackRow
                track={item.track}
                isCurrent={item.track.id === currentTrackId}
                isPlaying={isPlaying}
                onPress={handleTrackPress}
                onLongPress={setActionTrack}
                showTrackNumber
              />
            )
          }
          contentContainerStyle={{
            paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + theme.spacing.xl,
          }}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.artworkWrap}>
                <Artwork size={ARTWORK_SIZE} uri={artworkUri} seed={name} circular />
              </View>

              <Text style={styles.artistName} numberOfLines={2}>
                {name}
              </Text>
              <Text style={styles.meta}>
                {albumCount} {albumCount === 1 ? 'album' : 'albums'} · {tracks.length}{' '}
                {tracks.length === 1 ? 'track' : 'tracks'}
              </Text>

              <View style={styles.actions}>
                <Pressable
                  onPress={playAll}
                  style={({ pressed }) => [styles.playAll, pressed && styles.playAllPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Play all tracks by ${name}`}
                >
                  <Ionicons name="play" size={20} color={theme.colors.onPrimary} />
                  <Text style={styles.playAllLabel}>Play all</Text>
                </Pressable>

                <Pressable
                  onPress={shuffleArtist}
                  style={({ pressed }) => [styles.shuffleButton, pressed && styles.playAllPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Shuffle all tracks by ${name}`}
                >
                  <Ionicons name="shuffle" size={20} color={theme.colors.onSecondaryContainer} />
                </Pressable>

                <Pressable
                  onPress={() => tracks && setPlaylistTargets(tracks)}
                  style={({ pressed }) => [styles.shuffleButton, pressed && styles.playAllPressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Add all to a playlist"
                >
                  <Ionicons
                    name="add"
                    size={22}
                    color={theme.colors.onSecondaryContainer}
                  />
                </Pressable>
              </View>
            </View>
          }
        />
      )}

      <TrackActionsSheet
        track={actionTrack}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(track) => setPlaylistTargets([track])}
      />

      <AddToPlaylistSheet
        tracks={playlistTargets}
        onClose={() => setPlaylistTargets(null)}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    topBar: {
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    header: {
      alignItems: 'center',
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.lg,
      gap: theme.spacing.xs,
    },
    artworkWrap: {
      borderRadius: ARTWORK_SIZE / 2,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.3,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
      marginBottom: theme.spacing.md,
    },
    artistName: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    meta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.md,
    },
    shuffleButton: {
      width: 48,
      height: 48,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.secondaryContainer,
    },
    playAll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.4,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
    playAllPressed: {
      opacity: 0.85,
    },
    playAllLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onPrimary,
    },
    albumHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.lg,
      paddingBottom: theme.spacing.sm,
    },
    albumTitle: {
      ...theme.typescale.titleSmall,
      color: theme.colors.primary,
      flex: 1,
    },
  });

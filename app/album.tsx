import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackRow } from '../src/features/library/TrackRow';
import { TrackActionsSheet } from '../src/features/player/TrackActionsSheet';
import { AddToPlaylistSheet } from '../src/features/playlists/AddToPlaylistSheet';
import { useIsPlaying, useNowPlayingId } from '../src/features/player/usePlayer';
import { playerService } from '../src/services/audio/PlayerService';
import { getAlbumTracks } from '../src/services/db/trackRepository';
import { UNKNOWN_ARTIST, type Track } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { StateView } from '../src/ui/components/StateView';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { formatDuration } from '../src/utils/format';

const ARTWORK_SIZE = 168;

/**
 * Album detail: cover, totals, and the album's tracks in disc/track order.
 *
 * Identity arrives as (title, artist) params and the tracks are queried fresh, so
 * the screen stays correct even if the library is rescanned while it's open.
 */
export default function AlbumScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ title?: string; artist?: string }>();

  const title = params.title ?? '';
  const artist = params.artist ?? UNKNOWN_ARTIST;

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
        const rows = await getAlbumTracks(title, artist);
        if (!cancelled) setTracks(rows);
      } catch {
        if (!cancelled) setTracks([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [artist, title]);

  const source = `Album · ${title}`;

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
      // Explicit "Play" starts at the top in album order, whatever shuffle says.
      void playerService.playQueue(tracks, 0, { source, shuffle: false });
    }
  }, [source, tracks]);

  const shuffleAlbum = useCallback(() => {
    if (tracks && tracks.length > 0) void playerService.shuffleAll(tracks, source);
  }, [source, tracks]);

  const totalDuration = (tracks ?? []).reduce((sum, track) => sum + track.duration, 0);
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
          icon="disc-outline"
          title="Album not found"
          message="These tracks may have been removed since the last scan."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(track) => track.id}
          renderItem={({ item }) => (
            <TrackRow
              track={item}
              isCurrent={item.id === currentTrackId}
              isPlaying={isPlaying}
              onPress={handleTrackPress}
              onLongPress={setActionTrack}
              showTrackNumber
            />
          )}
          contentContainerStyle={{
            paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + theme.spacing.xl,
          }}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.artworkWrap}>
                <Artwork
                  size={ARTWORK_SIZE}
                  uri={artworkUri}
                  seed={`${artist}|${title}`}
                  radius={theme.shape.extraLarge}
                />
              </View>

              <Text style={styles.albumTitle} numberOfLines={2}>
                {title}
              </Text>
              <Text style={styles.albumArtist} numberOfLines={1}>
                {artist}
              </Text>
              <Text style={styles.meta}>
                {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'} ·{' '}
                {formatDuration(totalDuration)}
              </Text>

              <View style={styles.actions}>
                <Pressable
                  onPress={playAll}
                  style={({ pressed }) => [styles.playAll, pressed && styles.playAllPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Play ${title}`}
                >
                  <Ionicons name="play" size={20} color={theme.colors.onPrimary} />
                  <Text style={styles.playAllLabel}>Play</Text>
                </Pressable>

                <Pressable
                  onPress={shuffleAlbum}
                  style={({ pressed }) => [styles.shuffleButton, pressed && styles.playAllPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Shuffle ${title}`}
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
      borderRadius: theme.shape.extraLarge,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.3,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
      marginBottom: theme.spacing.md,
    },
    albumTitle: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    albumArtist: {
      ...theme.typescale.titleMedium,
      color: theme.colors.primary,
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
      paddingHorizontal: theme.spacing.xxl,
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
  });

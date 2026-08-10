import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLibrary } from '../../src/features/library/LibraryProvider';
import { LibraryStateView } from '../../src/features/library/LibraryStateView';
import { SortMenu, sortLabel } from '../../src/features/library/SortMenu';
import { TrackRow } from '../../src/features/library/TrackRow';
import { TrackActionsSheet } from '../../src/features/player/TrackActionsSheet';
import { AddToPlaylistSheet } from '../../src/features/playlists/AddToPlaylistSheet';
import { useIsPlaying, useNowPlayingId } from '../../src/features/player/usePlayer';
import { playerService } from '../../src/services/audio/PlayerService';
import type { Track } from '../../src/types/track';
import { ScreenHeader } from '../../src/ui/components/ScreenHeader';
import {
  MINI_PLAYER_HEIGHT,
  ROW_HEIGHT,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../src/ui/theme';

export default function SongsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { status, tracks, isRefreshing, sort, setSort, rescan } = useLibrary();
  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();
  const [sortMenuVisible, setSortMenuVisible] = useState(false);
  /** Track whose long-press menu is open, or null. */
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  /** Tracks queued for the playlist picker, or null when it's closed. */
  const [playlistTargets, setPlaylistTargets] = useState<Track[] | null>(null);

  const hasContent = status === 'ready' && tracks.length > 0;

  /**
   * Playing a row queues the whole visible library from that point, so next and
   * previous walk the list the user is looking at.
   */
  const handleTrackPress = useCallback(
    (track: Track) => {
      const index = tracks.findIndex((candidate) => candidate.id === track.id);
      void playerService.playQueue(tracks, index < 0 ? 0 : index);
    },
    [tracks],
  );

  const shuffleAll = useCallback(() => {
    void playerService.shuffleAll(tracks, 'All songs');
  }, [tracks]);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Track>) => (
      <TrackRow
        track={item}
        isCurrent={item.id === currentTrackId}
        isPlaying={isPlaying}
        onPress={handleTrackPress}
        onLongPress={setActionTrack}
      />
    ),
    [currentTrackId, handleTrackPress, isPlaying],
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        title="Songs"
        subtitle={hasContent ? `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}` : null}
        action={
          hasContent ? (
            <View style={styles.headerActions}>
              <Pressable
                onPress={shuffleAll}
                style={({ pressed }) => [styles.shuffleButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Shuffle all songs"
              >
                <Ionicons name="shuffle" size={20} color={theme.colors.onPrimary} />
              </Pressable>

              <Pressable
                onPress={() => router.push('/search')}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Search"
              >
                <Ionicons name="search" size={20} color={theme.colors.onSurfaceVariant} />
              </Pressable>

              <Pressable
                onPress={() => router.push('/settings')}
                style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Settings"
              >
                <Ionicons name="options" size={20} color={theme.colors.onSurfaceVariant} />
              </Pressable>

              <Pressable
                onPress={() => setSortMenuVisible(true)}
                style={({ pressed }) => [styles.sortChip, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Sort by ${sortLabel(sort)}. Change sort order.`}
              >
                <Ionicons name="swap-vertical" size={16} color={theme.colors.onSecondaryContainer} />
                <Text style={styles.sortLabel}>{sortLabel(sort)}</Text>
              </Pressable>
            </View>
          ) : null
        }
      />

      <View style={styles.content}>
        {/* Renders nothing once there are tracks to show. */}
        <LibraryStateView emptyMessage="We looked through this device's audio but didn't find any music files. Copy some songs over, then scan again." />

        {hasContent ? (
          <FlatList
            data={tracks}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            // Rows are a fixed height, so the list can skip measuring them.
            getItemLayout={getItemLayout}
            contentContainerStyle={{ paddingBottom: MINI_PLAYER_HEIGHT + theme.spacing.xxl }}
            refreshControl={
              <RefreshControl
                refreshing={isRefreshing}
                onRefresh={() => void rescan()}
                tintColor={theme.colors.primary}
                colors={[theme.colors.primary]}
                progressBackgroundColor={theme.colors.surfaceContainerHigh}
              />
            }
            initialNumToRender={12}
            maxToRenderPerBatch={12}
            windowSize={9}
            removeClippedSubviews
          />
        ) : null}
      </View>

      <SortMenu
        visible={sortMenuVisible}
        current={sort}
        onSelect={setSort}
        onClose={() => setSortMenuVisible(false)}
      />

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

const keyExtractor = (track: Track) => track.id;

const getItemLayout = (_data: ArrayLike<Track> | null | undefined, index: number) => ({
  length: ROW_HEIGHT,
  offset: ROW_HEIGHT * index,
  index,
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    content: {
      flex: 1,
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    /** M3 filled icon button, with the accent glow used elsewhere. */
    shuffleButton: {
      width: 44,
      height: 44,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primary,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.4,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    /** M3 assist chip. */
    sortChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.secondaryContainer,
    },
    pressed: {
      opacity: 0.7,
    },
    sortLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSecondaryContainer,
    },
  });

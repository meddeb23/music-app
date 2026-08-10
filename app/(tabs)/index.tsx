import { Ionicons } from '@expo/vector-icons';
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
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const { status, tracks, isRefreshing, sort, setSort, rescan } = useLibrary();
  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();
  const [sortMenuVisible, setSortMenuVisible] = useState(false);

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

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<Track>) => (
      <TrackRow
        track={item}
        isCurrent={item.id === currentTrackId}
        isPlaying={isPlaying}
        onPress={handleTrackPress}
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
            <Pressable
              onPress={() => setSortMenuVisible(true)}
              style={({ pressed }) => [styles.sortChip, pressed && styles.sortChipPressed]}
              accessibilityRole="button"
              accessibilityLabel={`Sort by ${sortLabel(sort)}. Change sort order.`}
            >
              <Ionicons name="swap-vertical" size={16} color={theme.colors.onSecondaryContainer} />
              <Text style={styles.sortLabel}>{sortLabel(sort)}</Text>
            </Pressable>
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
    sortChipPressed: {
      opacity: 0.7,
    },
    sortLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSecondaryContainer,
    },
  });

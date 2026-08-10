import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ReorderableList, {
  type ReorderableListReorderEvent,
} from 'react-native-reorderable-list';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useIsPlaying,
  useOrderIndex,
  useOrderedQueue,
  useQueueSource,
} from '../src/features/player/usePlayer';
import { playerService } from '../src/services/audio/PlayerService';
import { UNKNOWN_ARTIST, type Track } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { DragHandle, reorderAccessibility } from '../src/ui/components/DragHandle';
import { StateView } from '../src/ui/components/StateView';
import { MAX_FONT_MULTIPLIER, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { formatDuration } from '../src/utils/format';

/**
 * Up Next — the play order, with drag-to-reorder, jump, and remove.
 *
 * Reordering writes straight through to `PlayerService`, whose `moveInQueue`
 * keeps whatever is playing current regardless of where it lands. There's no
 * local copy of the order to keep in sync.
 */
export default function QueueScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const tracks = useOrderedQueue();
  const orderIndex = useOrderIndex();
  const isPlaying = useIsPlaying();
  const source = useQueueSource();

  const remaining = Math.max(tracks.length - orderIndex - 1, 0);
  const remainingDuration = tracks
    .slice(orderIndex + 1)
    .reduce((sum, track) => sum + track.duration, 0);

  const handleMove = useCallback((from: number, to: number) => {
    playerService.moveInQueue(from, to);
  }, []);

  const handleReorder = useCallback(({ from, to }: ReorderableListReorderEvent) => {
    playerService.moveInQueue(from, to);
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: Track; index: number }) => (
      <QueueRow
        track={item}
        index={index}
        count={tracks.length}
        isCurrent={index === orderIndex}
        isPlaying={isPlaying}
        onMove={handleMove}
      />
    ),
    [handleMove, isPlaying, orderIndex, tracks.length],
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + theme.spacing.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Close queue"
        >
          <Ionicons name="chevron-down" size={26} color={theme.colors.onSurface} />
        </Pressable>

        <View style={styles.topBarText}>
          <Text style={styles.topBarTitle}>Up next</Text>
          {source ? (
            <Text style={styles.topBarSource} numberOfLines={1}>
              {source}
            </Text>
          ) : null}
        </View>

        {tracks.length > 0 ? (
          <Pressable
            onPress={() => void playerService.clearQueue()}
            hitSlop={12}
            style={styles.iconButton}
            accessibilityRole="button"
            accessibilityLabel="Clear queue"
          >
            <Ionicons name="trash-outline" size={22} color={theme.colors.onSurfaceVariant} />
          </Pressable>
        ) : (
          <View style={styles.iconButton} />
        )}
      </View>

      {tracks.length === 0 ? (
        <StateView
          icon="list-outline"
          title="Queue is empty"
          message="Play something from your library and it'll show up here."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      ) : (
        <ReorderableList
          data={tracks}
          keyExtractor={(track, index) => `${track.id}:${index}`}
          renderItem={renderItem}
          onReorder={handleReorder}
          contentContainerStyle={{ paddingBottom: insets.bottom + theme.spacing.xxl }}
          // Autoscroll when a dragged row nears either end, so a long queue can be
          // reordered without repeatedly dropping and re-grabbing.
          autoscrollThreshold={0.15}
          autoscrollSpeedScale={1.2}
          ListHeaderComponent={
            <Text style={styles.summary}>
              {remaining} {remaining === 1 ? 'track' : 'tracks'} left ·{' '}
              {formatDuration(remainingDuration)} · hold the grip to reorder
            </Text>
          }
        />
      )}
    </View>
  );
}

/**
 * One entry in the queue.
 *
 * Not memoised: rows depend on their index and on the list length, and the queue
 * is short enough that it doesn't matter.
 */
function QueueRow({
  track,
  index,
  count,
  isCurrent,
  isPlaying,
  onMove,
}: {
  track: Track;
  index: number;
  count: number;
  isCurrent: boolean;
  isPlaying: boolean;
  onMove: (from: number, to: number) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View
      style={[styles.row, isCurrent && styles.rowCurrent]}
      // Lets assistive tech reorder without dragging, which it cannot do.
      {...reorderAccessibility({ index, count, onMove })}
    >
      <DragHandle label={track.title} />

      <Pressable
        style={styles.rowMain}
        onPress={() => void playerService.jumpTo(index)}
        accessibilityRole="button"
        accessibilityLabel={`Play ${track.title}`}
        accessibilityState={{ selected: isCurrent }}
      >
        <Artwork size={40} uri={track.artworkUri} seed={track.id} />

        <View style={styles.rowText}>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_MULTIPLIER}
            style={[styles.rowTitle, isCurrent && styles.rowTitleCurrent]}
          >
            {track.title}
          </Text>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_MULTIPLIER}
            style={styles.rowArtist}
          >
            {track.artist ?? UNKNOWN_ARTIST}
          </Text>
        </View>

        {isCurrent ? (
          <Ionicons
            name={isPlaying ? 'volume-high' : 'pause'}
            size={16}
            color={theme.colors.primary}
          />
        ) : null}
      </Pressable>

      <Pressable
        onPress={() => void playerService.removeFromQueue(index)}
        hitSlop={8}
        style={styles.removeButton}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${track.title} from queue`}
      >
        <Ionicons name="close" size={18} color={theme.colors.onSurfaceVariant} />
      </Pressable>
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
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.md,
      paddingBottom: theme.spacing.sm,
      gap: theme.spacing.sm,
    },
    topBarText: {
      flex: 1,
      alignItems: 'center',
    },
    topBarTitle: {
      ...theme.typescale.titleMedium,
      color: theme.colors.onSurface,
    },
    topBarSource: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    summary: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.sm,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingRight: theme.spacing.sm,
      // A dragged row lifts above the others, so it needs its own background
      // rather than inheriting the screen's.
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    rowCurrent: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    rowMain: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    rowTitle: {
      ...theme.typescale.bodyMedium,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    rowTitleCurrent: {
      color: theme.colors.primary,
    },
    rowArtist: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
    },
    removeButton: {
      width: 36,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

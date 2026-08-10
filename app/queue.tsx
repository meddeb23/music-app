import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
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
import { StateView } from '../src/ui/components/StateView';
import { useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { formatDuration } from '../src/utils/format';

/**
 * Up Next — the play order, with the ability to jump, remove, and reorder.
 *
 * Reordering is done with explicit move controls rather than drag-and-drop:
 * every RN drag library needs `react-native-reanimated` and
 * `react-native-gesture-handler`, both native modules, which would force a new
 * build. Dragging is a worthwhile refinement once a rebuild is happening anyway.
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

  const renderItem = useCallback(
    ({ item, index }: { item: Track; index: number }) => (
      <QueueRow
        track={item}
        index={index}
        isCurrent={index === orderIndex}
        isPlaying={isPlaying}
        isFirst={index === 0}
        isLast={index === tracks.length - 1}
      />
    ),
    [isPlaying, orderIndex, tracks.length],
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
        <FlatList
          data={tracks}
          keyExtractor={(track, index) => `${track.id}:${index}`}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: insets.bottom + theme.spacing.xxl }}
          ListHeaderComponent={
            <Text style={styles.summary}>
              {remaining} {remaining === 1 ? 'track' : 'tracks'} left ·{' '}
              {formatDuration(remainingDuration)}
            </Text>
          }
          initialNumToRender={14}
          removeClippedSubviews
        />
      )}
    </View>
  );
}

/**
 * One entry in the queue.
 *
 * Not memoised: rows depend on their neighbours (first/last disable the move
 * controls) and the list is short enough that it doesn't matter.
 */
function QueueRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isFirst,
  isLast,
}: {
  track: Track;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFirst: boolean;
  isLast: boolean;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={[styles.row, isCurrent && styles.rowCurrent]}>
      <Pressable
        style={styles.rowMain}
        onPress={() => void playerService.jumpTo(index)}
        accessibilityRole="button"
        accessibilityLabel={`Play ${track.title}`}
        accessibilityState={{ selected: isCurrent }}
      >
        <Artwork size={40} uri={track.artworkUri} seed={track.id} />

        <View style={styles.rowText}>
          <Text numberOfLines={1} style={[styles.rowTitle, isCurrent && styles.rowTitleCurrent]}>
            {track.title}
          </Text>
          <Text numberOfLines={1} style={styles.rowArtist}>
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

      <View style={styles.rowActions}>
        <Pressable
          onPress={() => playerService.moveInQueue(index, index - 1)}
          disabled={isFirst}
          hitSlop={8}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel={`Move ${track.title} up`}
        >
          <Ionicons
            name="chevron-up"
            size={18}
            color={isFirst ? theme.colors.onSurfaceFaint : theme.colors.onSurfaceVariant}
          />
        </Pressable>

        <Pressable
          onPress={() => playerService.moveInQueue(index, index + 1)}
          disabled={isLast}
          hitSlop={8}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel={`Move ${track.title} down`}
        >
          <Ionicons
            name="chevron-down"
            size={18}
            color={isLast ? theme.colors.onSurfaceFaint : theme.colors.onSurfaceVariant}
          />
        </Pressable>

        <Pressable
          onPress={() => void playerService.removeFromQueue(index)}
          hitSlop={8}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${track.title} from queue`}
        >
          <Ionicons name="close" size={18} color={theme.colors.onSurfaceVariant} />
        </Pressable>
      </View>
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
      paddingLeft: theme.spacing.lg,
      paddingRight: theme.spacing.sm,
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
    rowActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    actionButton: {
      width: 32,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { UNKNOWN_ARTIST, type Track } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import {
  MAX_FONT_MULTIPLIER,
  ROW_HEIGHT,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../ui/theme';
import { formatDuration } from '../../utils/format';

const ARTWORK_SIZE = 46;

type TrackRowProps = {
  track: Track;
  /** Marks this row as the loaded track. */
  isCurrent: boolean;
  /** Whether the loaded track is actually playing, for the row's icon. */
  isPlaying: boolean;
  onPress: (track: Track) => void;
  /** Opens the track's action menu. Omit to disable long-press. */
  onLongPress?: (track: Track) => void;
  /**
   * Show a track number instead of artwork. Used on album screens, where every
   * row would otherwise repeat the same cover.
   */
  showTrackNumber?: boolean;
};

/**
 * One row in a track list.
 *
 * Memoised and given only primitives beyond `track`, so scrolling a large
 * library doesn't re-render every visible row on each playback status tick —
 * only the row that gained or lost "current" status re-renders.
 */
export const TrackRow = memo(function TrackRow({
  track,
  isCurrent,
  isPlaying,
  onPress,
  onLongPress,
  showTrackNumber = false,
}: TrackRowProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const subtitle = track.artist ?? UNKNOWN_ARTIST;

  return (
    <Pressable
      onPress={() => onPress(track)}
      onLongPress={onLongPress ? () => onLongPress(track) : undefined}
      // Long-press opens the action menu; without a delay it fights a quick tap.
      delayLongPress={350}
      style={({ pressed }) => [
        styles.row,
        isCurrent && styles.rowCurrent,
        pressed && styles.rowPressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Play ${track.title} by ${subtitle}`}
      accessibilityHint={onLongPress ? 'Long press for more options' : undefined}
      accessibilityState={{ selected: isCurrent }}
    >
      {showTrackNumber ? (
        <View style={styles.trackNumber}>
          <Text style={[styles.trackNumberText, isCurrent && styles.textCurrent]}>
            {track.trackNumber ?? '–'}
          </Text>
        </View>
      ) : (
        <Artwork size={ARTWORK_SIZE} uri={track.artworkUri} seed={track.id} />
      )}

      <View style={styles.text}>
        <Text
          numberOfLines={1}
          maxFontSizeMultiplier={MAX_FONT_MULTIPLIER}
          style={[styles.title, isCurrent && styles.textCurrent]}
        >
          {track.title}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_MULTIPLIER} style={styles.subtitle}>
          {subtitle}
        </Text>
      </View>

      {isCurrent ? (
        <Ionicons
          name={isPlaying ? 'volume-high' : 'pause'}
          size={16}
          color={theme.colors.primary}
          style={styles.stateIcon}
        />
      ) : null}

      <Text style={styles.duration}>{formatDuration(track.duration)}</Text>
    </Pressable>
  );
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      height: ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    /*
     * The playing row gets a filled container rather than only coloured text —
     * on a dark surface a tonal block is far easier to spot while scrolling.
     */
    rowCurrent: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceContainerHigh,
    },
    trackNumber: {
      width: ARTWORK_SIZE,
      alignItems: 'center',
    },
    trackNumberText: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onSurfaceFaint,
      fontVariant: ['tabular-nums'],
    },
    text: {
      flex: 1,
      gap: 1,
    },
    title: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    textCurrent: {
      color: theme.colors.primary,
    },
    subtitle: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
    },
    stateIcon: {
      marginRight: theme.spacing.xs,
    },
    duration: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceFaint,
      fontVariant: ['tabular-nums'],
    },
  });

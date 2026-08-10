import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { playerService } from '../../services/audio/PlayerService';
import { UNKNOWN_ARTIST } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import {
  MAX_FONT_MULTIPLIER,
  MINI_PLAYER_HEIGHT,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../ui/theme';
import {
  useHasNext,
  useIsPlaying,
  useNowPlaying,
  usePlaybackDuration,
  usePlaybackPosition,
} from './usePlayer';

const ARTWORK_SIZE = 44;

/**
 * Compact always-visible player, styled as a floating M3 card.
 *
 * Renders nothing until a track is loaded, so the tab bar sits flush against the
 * list on a cold start.
 *
 * Tapping the body opens the full Now Playing screen; the transport buttons stop
 * that press from propagating so they don't navigate as a side effect.
 */
export function MiniPlayer() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const track = useNowPlaying();
  const isPlaying = useIsPlaying();
  const hasNext = useHasNext();
  const position = usePlaybackPosition();
  const duration = usePlaybackDuration();

  if (!track) return null;

  const progress = duration > 0 ? Math.min(Math.max(position / duration, 0), 1) : 0;

  return (
    <View style={styles.container}>
      <Pressable
        style={styles.body}
        onPress={() => router.push('/player')}
        accessibilityRole="button"
        accessibilityLabel={`Now playing ${track.title}. Open player.`}
      >
        <Artwork size={ARTWORK_SIZE} uri={track.artworkUri} seed={track.id} />

        <View style={styles.text}>
          <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_MULTIPLIER} style={styles.title}>
            {track.title}
          </Text>
          <Text
            numberOfLines={1}
            maxFontSizeMultiplier={MAX_FONT_MULTIPLIER}
            style={styles.subtitle}
          >
            {track.artist ?? UNKNOWN_ARTIST}
          </Text>
        </View>

        <Pressable
          onPress={() => void playerService.togglePlayPause()}
          hitSlop={10}
          style={styles.playButton}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
        >
          <Ionicons
            name={isPlaying ? 'pause' : 'play'}
            size={20}
            color={theme.colors.onPrimary}
            style={isPlaying ? undefined : styles.playIconNudge}
          />
        </Pressable>

        <Pressable
          onPress={() => void playerService.next()}
          disabled={!hasNext}
          hitSlop={10}
          style={styles.control}
          accessibilityRole="button"
          accessibilityLabel="Next track"
        >
          <Ionicons
            name="play-skip-forward"
            size={22}
            color={hasNext ? theme.colors.onSurface : theme.colors.onSurfaceFaint}
          />
        </Pressable>
      </Pressable>

      {/* Hairline progress along the card's bottom edge. Non-interactive —
          seeking lives in the full player. */}
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progress * 100}%` }]} />
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      // Inset from the screen edges so it reads as a floating card rather than a
      // docked bar — the single biggest visual difference from the old design.
      marginHorizontal: theme.spacing.md,
      borderRadius: theme.shape.large,
      backgroundColor: theme.colors.surfaceContainerHigh,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.outlineVariant,
      overflow: 'hidden',
      // M3 uses tonal elevation on dark themes, but a real shadow is what lifts
      // the card off the list scrolling underneath it.
      shadowColor: '#000',
      shadowOpacity: 0.45,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    body: {
      height: MINI_PLAYER_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.sm,
      gap: theme.spacing.md,
    },
    text: {
      flex: 1,
      gap: 1,
    },
    title: {
      ...theme.typescale.titleSmall,
      color: theme.colors.onSurface,
    },
    subtitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    playButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primary,
    },
    playIconNudge: {
      // Optical centring: a play triangle looks left-heavy in a circle.
      marginLeft: 2,
    },
    control: {
      padding: theme.spacing.xs,
      marginRight: theme.spacing.xs,
    },
    progressTrack: {
      height: 2,
      backgroundColor: theme.colors.surfaceContainerHighest,
    },
    progressFill: {
      height: '100%',
      backgroundColor: theme.colors.primary,
    },
  });

import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Dimensions, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  useHasNext,
  useHasPrevious,
  useIsBuffering,
  useIsPlaying,
  useNowPlaying,
  useOrderIndex,
  usePlaybackDuration,
  usePlaybackError,
  usePlaybackPosition,
  useQueueLength,
  useQueueSource,
  useRepeatMode,
  useShuffleEnabled,
} from '../src/features/player/usePlayer';
import { playerService } from '../src/services/audio/PlayerService';
import { isFavourite, toggleFavourite } from '../src/services/db/playlistRepository';
import { UNKNOWN_ARTIST } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { SeekBar } from '../src/ui/components/SeekBar';
import { StateView } from '../src/ui/components/StateView';
import { spacing, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';

/** Artwork takes most of the width but is capped so it can't crowd the controls. */
const ARTWORK_SIZE = Math.min(Dimensions.get('window').width - spacing.xl * 2, 340);

export default function NowPlayingScreen() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const track = useNowPlaying();
  const isPlaying = useIsPlaying();
  const isBuffering = useIsBuffering();
  const hasNext = useHasNext();
  const hasPrevious = useHasPrevious();
  const position = usePlaybackPosition();
  const duration = usePlaybackDuration();
  const error = usePlaybackError();
  const repeatMode = useRepeatMode();
  const shuffleEnabled = useShuffleEnabled();
  const queueLength = useQueueLength();
  const orderIndex = useOrderIndex();
  const queueSource = useQueueSource();
  const insets = useSafeAreaInsets();

  const [favourite, setFavourite] = useState(false);

  // Re-read whenever the track changes, so the heart matches what's playing.
  useEffect(() => {
    if (!track) return;
    let cancelled = false;

    void (async () => {
      const state = await isFavourite(track.id);
      if (!cancelled) setFavourite(state);
    })();

    return () => {
      cancelled = true;
    };
  }, [track]);

  const handleSeek = useCallback((seconds: number) => {
    void playerService.seekTo(seconds);
  }, []);

  return (
    <View
      style={[
        styles.screen,
        { paddingTop: insets.top + spacing.sm, paddingBottom: insets.bottom + spacing.xl },
      ]}
    >
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Close player"
        >
          <Ionicons name="chevron-down" size={28} color={theme.colors.onSurface} />
        </Pressable>
        <View style={styles.topBarText}>
          <Text style={styles.topBarLabel}>Now playing</Text>
          {queueLength > 0 ? (
            <Text style={styles.topBarSource} numberOfLines={1}>
              {queueSource ? `${queueSource} · ` : ''}
              {orderIndex + 1} of {queueLength}
            </Text>
          ) : null}
        </View>

        <Pressable
          onPress={() => router.push('/queue')}
          hitSlop={12}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Show queue"
        >
          <Ionicons name="list" size={24} color={theme.colors.onSurface} />
        </Pressable>
      </View>

      {!track ? (
        <StateView
          icon="musical-note-outline"
          title="Nothing playing"
          message="Pick a song from your library to start listening."
          actionLabel="Back to songs"
          onAction={() => router.back()}
        />
      ) : (
        <View style={styles.body}>
          <View style={styles.artworkWrap}>
            <Artwork
              size={ARTWORK_SIZE}
              uri={track.artworkUri}
              seed={track.id}
              radius={theme.shape.extraLarge}
            />
          </View>

          <View style={styles.meta}>
            <Text numberOfLines={2} style={styles.title}>
              {track.title}
            </Text>
            <Text numberOfLines={1} style={styles.artist}>
              {track.artist ?? UNKNOWN_ARTIST}
            </Text>
            {track.album ? (
              <Text numberOfLines={1} style={styles.album}>
                {track.album}
                {track.year ? ` · ${track.year}` : ''}
              </Text>
            ) : null}
          </View>

          <View style={styles.seekArea}>
            <SeekBar position={position} duration={duration} onSeek={handleSeek} />
          </View>

          <View style={styles.controls}>
            <Pressable
              onPress={() => void playerService.previous()}
              hitSlop={12}
              style={({ pressed }) => [styles.sideControl, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel={hasPrevious ? 'Previous track' : 'Restart track'}
            >
              <Ionicons name="play-skip-back" size={30} color={theme.colors.onSurface} />
            </Pressable>

            <Pressable
              onPress={() => void playerService.togglePlayPause()}
              style={({ pressed }) => [styles.playButton, pressed && styles.playButtonPressed]}
              accessibilityRole="button"
              accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
            >
              <Ionicons
                // Optical centring: a play triangle looks left-heavy in a circle.
                style={isPlaying ? undefined : styles.playIconNudge}
                name={isPlaying ? 'pause' : 'play'}
                size={36}
                color={theme.colors.onPrimary}
              />
            </Pressable>

            <Pressable
              onPress={() => void playerService.next()}
              disabled={!hasNext}
              hitSlop={12}
              style={({ pressed }) => [styles.sideControl, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Next track"
            >
              <Ionicons
                name="play-skip-forward"
                size={30}
                color={hasNext ? theme.colors.onSurface : theme.colors.onSurfaceFaint}
              />
            </Pressable>
          </View>

          {/* Shuffle, favourite, and repeat sit below the transport as M3
              secondary actions. */}
          <View style={styles.modeRow}>
            <Pressable
              onPress={() => playerService.toggleShuffle()}
              hitSlop={10}
              style={({ pressed }) => [
                styles.modeButton,
                shuffleEnabled && styles.modeButtonActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={shuffleEnabled ? 'Shuffle on' : 'Shuffle off'}
              accessibilityState={{ selected: shuffleEnabled }}
            >
              <Ionicons
                name="shuffle"
                size={20}
                color={shuffleEnabled ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
              />
            </Pressable>

            <Pressable
              onPress={() => {
                // Optimistic: reflect the tap immediately, then persist.
                setFavourite((current) => !current);
                void toggleFavourite(track.id);
              }}
              hitSlop={10}
              style={({ pressed }) => [
                styles.modeButton,
                favourite && styles.modeButtonActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={favourite ? 'Remove from favourites' : 'Add to favourites'}
              accessibilityState={{ selected: favourite }}
            >
              <Ionicons
                name={favourite ? 'heart' : 'heart-outline'}
                size={20}
                color={favourite ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
              />
            </Pressable>

            <Pressable
              onPress={() => playerService.cycleRepeatMode()}
              hitSlop={10}
              style={({ pressed }) => [
                styles.modeButton,
                repeatMode !== 'off' && styles.modeButtonActive,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityLabel={
                repeatMode === 'off'
                  ? 'Repeat off'
                  : repeatMode === 'all'
                    ? 'Repeat all'
                    : 'Repeat one'
              }
              accessibilityState={{ selected: repeatMode !== 'off' }}
            >
              <Ionicons
                // `repeat-one` isn't in the icon set, so the count rides alongside.
                name="repeat"
                size={20}
                color={repeatMode !== 'off' ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
              />
              {repeatMode === 'one' ? <Text style={styles.repeatOneBadge}>1</Text> : null}
            </Pressable>
          </View>

          <Text style={styles.status}>
            {error ? `Playback error: ${error}` : isBuffering ? 'Buffering…' : ''}
          </Text>
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
      paddingHorizontal: theme.spacing.xl,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    topBarText: {
      flex: 1,
      alignItems: 'center',
      gap: 1,
    },
    topBarLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 1.4,
    },
    topBarSource: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceFaint,
    },
    iconButton: {
      width: 40,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xl,
    },
    modeButton: {
      width: 44,
      height: 44,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    modeButtonActive: {
      backgroundColor: theme.colors.primary,
    },
    repeatOneBadge: {
      position: 'absolute',
      // Sits in the lower-right of the icon, where Material puts the "1".
      right: 8,
      bottom: 6,
      ...theme.typescale.labelSmall,
      fontSize: 9,
      lineHeight: 10,
      fontWeight: '700',
      color: theme.colors.onPrimary,
    },
    body: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing.xl,
    },
    /*
     * Wrapper exists purely to cast an accent-tinted glow behind the cover — the
     * artwork itself clips its children, so the shadow has to live outside it.
     */
    artworkWrap: {
      borderRadius: theme.shape.extraLarge,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.35,
      shadowRadius: 28,
      shadowOffset: { width: 0, height: 10 },
      elevation: 16,
    },
    meta: {
      alignSelf: 'stretch',
      alignItems: 'center',
      gap: theme.spacing.xs,
    },
    title: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    artist: {
      ...theme.typescale.titleMedium,
      color: theme.colors.primary,
    },
    album: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    seekArea: {
      alignSelf: 'stretch',
    },
    controls: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing.xxl,
    },
    sideControl: {
      width: 56,
      height: 56,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainerHigh,
    },
    pressed: {
      opacity: 0.7,
    },
    playButton: {
      width: 76,
      height: 76,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primary,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.55,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 0 },
      elevation: 12,
    },
    playButtonPressed: {
      opacity: 0.85,
      transform: [{ scale: 0.97 }],
    },
    playIconNudge: {
      marginLeft: 4,
    },
    status: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      height: 18,
    },
  });

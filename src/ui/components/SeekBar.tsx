import { useCallback, useMemo, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native';

import { formatDuration } from '../../utils/format';
import { useThemedStyles, type Theme } from '../theme';

const TRACK_HEIGHT = 6;
const THUMB_SIZE = 16;
/** Vertical padding that makes the thin bar comfortable to grab. */
const TOUCH_PADDING = 14;

type SeekBarProps = {
  /** Current playback position in seconds. */
  position: number;
  /** Track length in seconds. */
  duration: number;
  /** Called once, on release, with the seconds to seek to. */
  onSeek: (seconds: number) => void;
  /** Hide the elapsed / remaining labels (used by the compact mini player). */
  hideLabels?: boolean;
};

/**
 * Draggable progress bar.
 *
 * Built on `PanResponder` rather than a slider library because every RN slider
 * package needs native code, which would rule out a JS-only update. It also lets
 * us get the important detail right: while a drag is active the incoming
 * `position` prop is ignored, so the thumb tracks the finger instead of being
 * yanked back twice a second by status updates.
 */
export function SeekBar({ position, duration, onSeek, hideLabels = false }: SeekBarProps) {
  const styles = useThemedStyles(createStyles);
  const [width, setWidth] = useState(0);
  const [dragSeconds, setDragSeconds] = useState<number | null>(null);

  const secondsAt = useCallback(
    (locationX: number): number => {
      if (width <= 0 || duration <= 0) return 0;
      const ratio = Math.min(Math.max(locationX / width, 0), 1);
      return ratio * duration;
    },
    [duration, width],
  );

  /**
   * Rebuilt whenever the geometry changes rather than reading live values from
   * refs. Neither `width` nor `duration` changes mid-drag, so an in-flight
   * gesture never sees a stale closure.
   */
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Keep the gesture even if a parent (scroll view, sheet) wants it.
        onPanResponderTerminationRequest: () => false,

        onPanResponderGrant: (event) => {
          setDragSeconds(secondsAt(event.nativeEvent.locationX));
        },
        onPanResponderMove: (event, gesture: PanResponderGestureState) => {
          // `locationX` is unreliable once the finger leaves the view, so work
          // from where the gesture started plus how far it has travelled.
          const startX = event.nativeEvent.locationX - gesture.dx;
          setDragSeconds(secondsAt(startX + gesture.dx));
        },
        onPanResponderRelease: (event, gesture) => {
          const startX = event.nativeEvent.locationX - gesture.dx;
          onSeek(secondsAt(startX + gesture.dx));
          setDragSeconds(null);
        },
        onPanResponderTerminate: () => {
          setDragSeconds(null);
        },
      }),
    [onSeek, secondsAt],
  );

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    setWidth(event.nativeEvent.layout.width);
  }, []);

  const dragging = dragSeconds !== null;
  const shown = dragSeconds ?? position;
  const progress = duration > 0 ? Math.min(Math.max(shown / duration, 0), 1) : 0;
  const remaining = Math.max(duration - shown, 0);

  return (
    <View>
      <View
        style={styles.touchArea}
        onLayout={handleLayout}
        hitSlop={{ top: TOUCH_PADDING, bottom: TOUCH_PADDING }}
        accessibilityRole="adjustable"
        accessibilityLabel="Playback position"
        accessibilityValue={{
          min: 0,
          max: Math.max(Math.floor(duration), 0),
          now: Math.floor(shown),
          text: `${formatDuration(shown)} of ${formatDuration(duration)}`,
        }}
        {...panResponder.panHandlers}
      >
        <View style={styles.track}>
          <View style={[styles.fill, { width: `${progress * 100}%` }]} />
        </View>
        <View
          style={[
            styles.thumb,
            // Offset by half the thumb so its centre sits on the position.
            { left: Math.max(progress * width - THUMB_SIZE / 2, 0) },
            dragging && styles.thumbActive,
          ]}
        />
      </View>

      {!hideLabels && (
        <View style={styles.labels}>
          <Text style={[styles.label, dragging && styles.labelActive]}>
            {formatDuration(shown)}
          </Text>
          <Text style={styles.label}>-{formatDuration(remaining)}</Text>
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    touchArea: {
      height: THUMB_SIZE + TOUCH_PADDING,
      justifyContent: 'center',
    },
    track: {
      height: TRACK_HEIGHT,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.surfaceContainerHighest,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
    },
    thumb: {
      position: 'absolute',
      width: THUMB_SIZE,
      height: THUMB_SIZE,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
      // Accent glow — the main thing that makes the control feel alive.
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.8,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    thumbActive: {
      transform: [{ scale: 1.35 }],
    },
    labels: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      marginTop: theme.spacing.xs,
    },
    label: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
    labelActive: {
      color: theme.colors.primary,
    },
  });

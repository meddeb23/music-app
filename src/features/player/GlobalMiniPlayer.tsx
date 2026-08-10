import { useSegments } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_HEIGHT, spacing } from '../../ui/theme';
import { MiniPlayer } from './MiniPlayer';

/**
 * Places the mini player above every screen in the app.
 *
 * It lives at the root rather than inside the tab layout because the album and
 * artist screens are Stack routes *outside* the tab group — when they were
 * pushed, they covered the tab layout and took the mini player with them, so a
 * song started from an artist page had no visible player until you navigated
 * back.
 *
 * Because it now floats above everything, two things have to be handled here:
 * where the bottom of the screen actually is, and when not to show at all.
 */
export function GlobalMiniPlayer() {
  const insets = useSafeAreaInsets();
  const segments = useSegments();

  // The full player and the queue are modals that already own the bottom of the
  // screen; a mini player would be drawn over them.
  const isModalScreen = segments.includes('player') || segments.includes('queue');
  if (isModalScreen) return null;

  // Inside the tab group the tab bar occupies the bottom of the screen, so the
  // mini player sits above it. Pushed screens have no tab bar, so it drops to
  // just above the safe area.
  const insideTabs = segments[0] === '(tabs)';
  // The extra gap keeps the floating card from touching the tab bar or the
  // bottom of the screen.
  const bottom = (insideTabs ? TAB_BAR_HEIGHT + insets.bottom : insets.bottom) + spacing.sm;

  return (
    <View style={[styles.container, { bottom }]} pointerEvents="box-none">
      <MiniPlayer />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
});

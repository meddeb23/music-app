import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { LibraryProvider } from '../src/features/library/LibraryProvider';
import { GlobalMiniPlayer } from '../src/features/player/GlobalMiniPlayer';
import { AnimatedSplash, preventSplashAutoHide } from '../src/features/splash/AnimatedSplash';
import { playerService } from '../src/services/audio/PlayerService';
import { ThemeProvider, useTheme } from '../src/ui/theme';

// Must run before the first render, or the native splash auto-hides and the app
// flashes into view ahead of the animation.
preventSplashAutoHide();

export default function RootLayout() {
  useEffect(() => {
    // Configure the audio session and claim lock-screen controls up front, so the
    // first tap on a track starts playing instead of waiting on setup. Then reload
    // the previous queue and position — paused, since reopening an app shouldn't
    // start making noise.
    void playerService.init().then(() => playerService.restoreSession());
  }, []);

  return (
    // Required by react-native-gesture-handler, which the drag-to-reorder lists
    // depend on. It has to be the outermost view or gestures inside it never
    // receive touches.
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        {/* Theme wraps the library so every screen and state view can read tokens. */}
        <ThemeProvider>
          <LibraryProvider>
            <AppShell />
          </LibraryProvider>
        </ThemeProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});

/**
 * Split from `RootLayout` because it needs `useTheme()`, which is only available
 * below `ThemeProvider`.
 */
function AppShell() {
  const theme = useTheme();
  const [splashDone, setSplashDone] = useState(false);

  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.surfaceContainerLowest },
        }}
      >
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="album" />
        <Stack.Screen name="artist" />
        <Stack.Screen name="playlist" />
        <Stack.Screen name="folder" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="search" />
        <Stack.Screen
          name="player"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen
          name="queue"
          options={{ presentation: 'modal', animation: 'slide_from_bottom' }}
        />
      </Stack>

      {/* Floats above every screen, so playback stays reachable from anywhere. */}
      <GlobalMiniPlayer />

      {/* Unmounted once finished, so it costs nothing for the rest of the session. */}
      {!splashDone ? <AnimatedSplash onFinish={() => setSplashDone(true)} /> : null}
    </>
  );
}

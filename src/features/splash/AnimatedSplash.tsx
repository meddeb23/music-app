import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';

/**
 * Animated launch sequence.
 *
 * ## Why an overlay rather than an animated splash
 *
 * The native splash screen cannot animate — Android draws it from a static
 * drawable before any JS exists. So this renders a React overlay whose first
 * frame is pixel-identical to the native splash, hides the native one only once
 * the overlay has laid out, and animates from there. The handoff is invisible
 * because both show the same logo at the same size on the same background.
 *
 * ## Why two images
 *
 * The ring and the triangle are separate assets so the ring can rotate on its own.
 * Rotating the whole logo would spin the play triangle, which reads as broken
 * rather than as motion. They're generated from the same SVG geometry at identical
 * coverage, so stacked they reproduce the static logo exactly.
 *
 * Uses React Native's built-in `Animated`, deliberately: `reanimated` is a native
 * module and would have meant another dependency for a 1.1s animation.
 */

/** Matches the `backgroundColor` configured for the native splash in app.json. */
const BACKGROUND = '#08070F';

/** Matches `imageWidth` in the native splash config, so the logo doesn't jump. */
const LOGO_SIZE = 200;

const TIMING = {
  /** Ring sweeps into place. */
  ring: 520,
  /** Triangle appears once the ring is most of the way there. */
  triangleDelay: 190,
  triangle: 340,
  /** Beat before dismissing, so the finished logo is actually seen. */
  hold: 220,
  fadeOut: 300,
};

export function AnimatedSplash({ onFinish }: { onFinish: () => void }) {
  /*
   * Created via `useState` initialisers rather than `useRef(...).current`.
   * Both give one stable instance for the component's life, but reading a ref
   * during render — which is what putting the value into a style does — is exactly
   * what React's lint rules warn about.
   */
  const [ringRotation] = useState(() => new Animated.Value(0));
  const [ringScale] = useState(() => new Animated.Value(0.86));
  const [ringOpacity] = useState(() => new Animated.Value(0));
  const [triangleScale] = useState(() => new Animated.Value(0.55));
  const [triangleOpacity] = useState(() => new Animated.Value(0));
  const [containerOpacity] = useState(() => new Animated.Value(1));

  const [reduceMotion, setReduceMotion] = useState<boolean | null>(null);
  const hasStarted = useRef(false);

  // Resolved before animating: someone who asked the OS to reduce motion should
  // not be shown a spinning logo.
  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      })
      .catch(() => {
        if (!cancelled) setReduceMotion(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const run = useCallback(() => {
    const finish = () => onFinish();

    if (reduceMotion) {
      // Straight to the finished state, then a plain cross-fade out.
      ringOpacity.setValue(1);
      ringScale.setValue(1);
      ringRotation.setValue(1);
      triangleOpacity.setValue(1);
      triangleScale.setValue(1);

      Animated.sequence([
        Animated.delay(TIMING.hold),
        Animated.timing(containerOpacity, {
          toValue: 0,
          duration: TIMING.fadeOut,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start(finish);
      return;
    }

    Animated.sequence([
      Animated.parallel([
        Animated.timing(ringOpacity, {
          toValue: 1,
          duration: TIMING.ring * 0.5,
          useNativeDriver: true,
        }),
        Animated.timing(ringRotation, {
          toValue: 1,
          duration: TIMING.ring,
          // Decelerating, so the ring settles rather than stopping dead.
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(ringScale, {
          toValue: 1,
          duration: TIMING.ring,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(TIMING.triangleDelay),
          Animated.parallel([
            Animated.timing(triangleOpacity, {
              toValue: 1,
              duration: TIMING.triangle * 0.7,
              useNativeDriver: true,
            }),
            Animated.timing(triangleScale, {
              toValue: 1,
              duration: TIMING.triangle,
              // Slight overshoot: the play arrow lands with a bit of snap.
              easing: Easing.out(Easing.back(1.7)),
              useNativeDriver: true,
            }),
          ]),
        ]),
      ]),
      Animated.delay(TIMING.hold),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: TIMING.fadeOut,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(finish);
  }, [
    containerOpacity,
    onFinish,
    reduceMotion,
    ringOpacity,
    ringRotation,
    ringScale,
    triangleOpacity,
    triangleScale,
  ]);

  /**
   * Hides the native splash and animates, exactly once.
   *
   * Two preconditions have to be met and they can complete in either order: the
   * overlay must have laid out (hiding the native splash before that would flash
   * the app underneath) and the reduce-motion lookup must have resolved. Whichever
   * finishes last calls this; the ref makes the second call a no-op.
   */
  const [hasLaidOut, setHasLaidOut] = useState(false);

  useEffect(() => {
    if (!hasLaidOut || reduceMotion === null || hasStarted.current) return;
    hasStarted.current = true;

    void (async () => {
      try {
        await SplashScreen.hideAsync();
      } catch {
        // Already hidden — harmless, and the animation should still run.
      }
      run();
    })();
  }, [hasLaidOut, reduceMotion, run]);

  const handleLayout = useCallback((_event: LayoutChangeEvent) => {
    setHasLaidOut(true);
  }, []);

  const spin = ringRotation.interpolate({
    inputRange: [0, 1],
    // Just under a half turn: enough to read as motion without looking like a
    // loading spinner.
    outputRange: ['-150deg', '0deg'],
  });

  return (
    <Animated.View
      style={[styles.container, { opacity: containerOpacity }]}
      onLayout={handleLayout}
      // Purely decorative, and it's about to disappear.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // Left touchable on purpose: it swallows taps so nothing behind the overlay
      // can be hit while it's still covering the screen.
    >
      <View style={styles.logo}>
        <Animated.Image
          source={require('../../../assets/splash-ring.png')}
          style={[
            styles.layer,
            { opacity: ringOpacity, transform: [{ rotate: spin }, { scale: ringScale }] },
          ]}
          resizeMode="contain"
        />
        <Animated.Image
          source={require('../../../assets/splash-triangle.png')}
          style={[
            styles.layer,
            { opacity: triangleOpacity, transform: [{ scale: triangleScale }] },
          ]}
          resizeMode="contain"
        />
      </View>
    </Animated.View>
  );
}

/**
 * Keeps the native splash up until the overlay takes over.
 *
 * Called at module scope from the root layout — it has to run before the first
 * render, or the native splash auto-hides and the app flashes into view.
 */
export function preventSplashAutoHide(): void {
  void SplashScreen.preventAutoHideAsync().catch(() => {
    // Throws if the splash is already gone; nothing to hold back in that case.
  });
}

/** Spelled out rather than via `StyleSheet.absoluteFillObject`, which these RN types don't expose. */
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

const styles = StyleSheet.create({
  container: {
    ...FILL,
    backgroundColor: BACKGROUND,
    alignItems: 'center',
    justifyContent: 'center',
    // Above every screen, including modals.
    zIndex: 100,
    elevation: 100,
  },
  logo: {
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
  layer: {
    ...FILL,
    width: LOGO_SIZE,
    height: LOGO_SIZE,
  },
});

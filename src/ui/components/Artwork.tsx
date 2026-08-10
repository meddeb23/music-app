import { Ionicons } from '@expo/vector-icons';
import { memo, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';

import { useTheme } from '../theme';

type ArtworkProps = {
  size: number;
  /** Cached cover URI, or null to draw the placeholder. */
  uri?: string | null;
  /**
   * Stable string used to pick a placeholder tint — normally a track id or album
   * key, so the same item keeps the same colour between renders and launches.
   */
  seed?: string;
  radius?: number;
  /** Round, for artists rather than albums. */
  circular?: boolean;
};

/**
 * Album-art slot: renders the cached cover when there is one, and a tinted
 * placeholder otherwise.
 *
 * Cached covers live in the OS cache directory, which can be evicted at any
 * time, so a load failure is expected rather than exceptional — it falls back to
 * the placeholder and the next scan re-extracts the file.
 */
export const Artwork = memo(function Artwork({
  size,
  uri,
  seed,
  radius,
  circular = false,
}: ArtworkProps) {
  const theme = useTheme();
  const [failed, setFailed] = useState(false);

  const borderRadius = circular ? size / 2 : (radius ?? theme.shape.medium);
  const showImage = Boolean(uri) && !failed;

  return (
    <View
      style={[
        styles.container,
        {
          width: size,
          height: size,
          borderRadius,
          backgroundColor: showImage
            ? theme.colors.surfaceContainer
            : placeholderTint(seed, theme.colors.surfaceContainerHigh, theme.colors.primaryContainer),
          // A hairline keeps art from bleeding into an equally dark surface.
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: theme.colors.outlineVariant,
        },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri: uri! }}
          style={{ width: size, height: size, borderRadius }}
          onError={() => setFailed(true)}
          resizeMode="cover"
        />
      ) : (
        <Ionicons
          name="musical-notes"
          size={size * 0.4}
          color={theme.colors.onSurfaceFaint}
        />
      )}
    </View>
  );
});

/**
 * Deterministic placeholder tint: alternates between the neutral raised surface
 * and the palette's accent container, so a long list has visual rhythm without
 * introducing colours the palette doesn't own.
 */
function placeholderTint(seed: string | undefined, neutral: string, accent: string): string {
  if (!seed) return neutral;

  // Cheap deterministic hash (djb2).
  let hash = 5381;
  for (let i = 0; i < seed.length; i += 1) {
    hash = ((hash << 5) + hash + seed.charCodeAt(i)) | 0;
  }
  // Roughly a third accent, which reads as an accent rather than a pattern.
  return Math.abs(hash) % 3 === 0 ? accent : neutral;
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});

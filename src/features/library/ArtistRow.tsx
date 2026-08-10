import { Ionicons } from '@expo/vector-icons';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Artist } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import {
  MAX_FONT_MULTIPLIER,
  ROW_HEIGHT,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../ui/theme';

const ARTWORK_SIZE = 48;

/** Artist rows are slightly taller than track rows. */
export const ARTIST_ROW_HEIGHT = ROW_HEIGHT + 8;

/** One row in the artists list. */
export const ArtistRow = memo(function ArtistRow({
  artist,
  onPress,
}: {
  artist: Artist;
  onPress: (artist: Artist) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const albumLabel = `${artist.albumCount} ${artist.albumCount === 1 ? 'album' : 'albums'}`;
  const trackLabel = `${artist.trackCount} ${artist.trackCount === 1 ? 'track' : 'tracks'}`;

  return (
    <Pressable
      onPress={() => onPress(artist)}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${artist.name}, ${albumLabel}, ${trackLabel}`}
    >
      {/* Circular, to read as a person rather than an album cover. */}
      <Artwork size={ARTWORK_SIZE} uri={artist.artworkUri} seed={artist.name} circular />

      <View style={styles.text}>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_MULTIPLIER} style={styles.name}>
          {artist.name}
        </Text>
        <Text numberOfLines={1} maxFontSizeMultiplier={MAX_FONT_MULTIPLIER} style={styles.meta}>
          {albumLabel} · {trackLabel}
        </Text>
      </View>

      <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceFaint} />
    </Pressable>
  );
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    row: {
      height: ARTIST_ROW_HEIGHT,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.md,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    text: {
      flex: 1,
      gap: 1,
    },
    name: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    meta: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
    },
  });

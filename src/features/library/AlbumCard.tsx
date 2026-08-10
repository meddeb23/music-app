import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { UNKNOWN_ARTIST, type Album } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';

type AlbumCardProps = {
  album: Album;
  /** Edge length of the artwork; the card matches it. */
  size: number;
  onPress: (album: Album) => void;
};

/** One tile in the albums grid. */
export const AlbumCard = memo(function AlbumCard({ album, size, onPress }: AlbumCardProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={() => onPress(album)}
      style={({ pressed }) => [styles.card, { width: size }, pressed && styles.cardPressed]}
      accessibilityRole="button"
      accessibilityLabel={`${album.title} by ${album.artist ?? UNKNOWN_ARTIST}, ${album.trackCount} tracks`}
    >
      <Artwork size={size} uri={album.artworkUri} seed={album.key} radius={theme.shape.large} />
      <View style={styles.text}>
        <Text numberOfLines={1} style={styles.title}>
          {album.title}
        </Text>
        <Text numberOfLines={1} style={styles.subtitle}>
          {album.artist ?? UNKNOWN_ARTIST}
        </Text>
      </View>
    </Pressable>
  );
});

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    card: {
      gap: theme.spacing.sm,
    },
    cardPressed: {
      opacity: 0.65,
    },
    text: {
      gap: 1,
      paddingHorizontal: theme.spacing.xs,
    },
    title: {
      ...theme.typescale.titleSmall,
      color: theme.colors.onSurface,
    },
    subtitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
  });

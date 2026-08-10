import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useLibrary } from '../src/features/library/LibraryProvider';
import { ScreenHeader } from '../src/ui/components/ScreenHeader';
import {
  MINI_PLAYER_HEIGHT,
  PALETTES,
  useSetPalette,
  useTheme,
  useThemedStyles,
  type Palette,
  type Theme,
} from '../src/ui/theme';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const setPalette = useSetPalette();
  const { tracks, albums, artists, forceRescan, isRefreshing } = useLibrary();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={26} color={theme.colors.onSurface} />
        </Pressable>
      </View>

      <ScreenHeader title="Settings" />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: MINI_PLAYER_HEIGHT + theme.spacing.xxl },
        ]}
      >
        <Text style={styles.sectionLabel}>Theme</Text>
        <Text style={styles.sectionHint}>
          Changes apply instantly and are remembered between launches.
        </Text>

        <View style={styles.paletteList}>
          {PALETTES.map((palette) => (
            <PaletteOption
              key={palette.id}
              palette={palette}
              selected={palette.id === theme.paletteId}
              onSelect={() => setPalette(palette.id)}
            />
          ))}
        </View>

        <Text style={styles.sectionLabel}>Library</Text>
        <View style={styles.card}>
          <StatRow label="Tracks" value={tracks.length} />
          <View style={styles.divider} />
          <StatRow label="Albums" value={albums.length} />
          <View style={styles.divider} />
          <StatRow label="Artists" value={artists.length} />
        </View>

        <Pressable
          onPress={() => void forceRescan()}
          disabled={isRefreshing}
          style={({ pressed }) => [
            styles.rescanButton,
            pressed && styles.rescanButtonPressed,
            isRefreshing && styles.rescanButtonDisabled,
          ]}
          accessibilityRole="button"
          accessibilityLabel="Re-read every song's tags"
        >
          <Ionicons name="refresh" size={18} color={theme.colors.onSecondaryContainer} />
          <Text style={styles.rescanLabel}>
            {isRefreshing ? 'Rescanning…' : 'Re-read all tags'}
          </Text>
        </Pressable>
        <Text style={styles.sectionHint}>
          A normal refresh skips files that haven&apos;t changed. This one re-reads every
          file — use it after editing tags elsewhere.
        </Text>
      </ScrollView>
    </View>
  );
}

/**
 * One palette row, previewing the scheme with its own colours rather than the
 * active theme's — so you can see what you're picking before you pick it.
 */
function PaletteOption({
  palette,
  selected,
  onSelect,
}: {
  palette: Palette;
  selected: boolean;
  onSelect: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { colors } = palette;

  return (
    <Pressable
      onPress={onSelect}
      style={({ pressed }) => [
        styles.paletteRow,
        {
          backgroundColor: colors.surfaceContainer,
          borderColor: selected ? colors.primary : colors.outlineVariant,
          borderWidth: selected ? 2 : StyleSheet.hairlineWidth,
        },
        pressed && styles.palettePressed,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${palette.name} theme. ${palette.description}.`}
    >
      {/* Three swatches: accent, its container, and the raised surface. */}
      <View style={styles.swatches}>
        <View style={[styles.swatch, { backgroundColor: colors.primary }]} />
        <View style={[styles.swatch, { backgroundColor: colors.primaryContainer }]} />
        <View
          style={[
            styles.swatch,
            { backgroundColor: colors.surfaceContainerHighest, borderColor: colors.outline },
          ]}
        />
      </View>

      <View style={styles.paletteText}>
        <Text style={[styles.paletteName, { color: colors.onSurface }]}>{palette.name}</Text>
        <Text style={[styles.paletteDescription, { color: colors.onSurfaceVariant }]}>
          {palette.description}
        </Text>
      </View>

      {selected ? (
        <View style={[styles.check, { backgroundColor: colors.primary }]}>
          <Ionicons name="checkmark" size={16} color={colors.onPrimary} />
        </View>
      ) : null}
    </Pressable>
  );
}

function StatRow({ label, value }: { label: string; value: number }) {
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.statRow}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    topBar: {
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    content: {
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.sm,
    },
    sectionLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 1.2,
      marginTop: theme.spacing.lg,
    },
    sectionHint: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      marginBottom: theme.spacing.xs,
    },
    paletteList: {
      gap: theme.spacing.sm,
    },
    paletteRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.md,
      borderRadius: theme.shape.large,
    },
    palettePressed: {
      opacity: 0.75,
    },
    swatches: {
      flexDirection: 'row',
      gap: theme.spacing.xs,
    },
    swatch: {
      width: 20,
      height: 36,
      borderRadius: theme.shape.small,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'transparent',
    },
    paletteText: {
      flex: 1,
      gap: 1,
    },
    paletteName: {
      ...theme.typescale.titleMedium,
    },
    paletteDescription: {
      ...theme.typescale.labelMedium,
    },
    check: {
      width: 24,
      height: 24,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    card: {
      backgroundColor: theme.colors.surfaceContainer,
      borderRadius: theme.shape.large,
      paddingHorizontal: theme.spacing.md,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.outlineVariant,
    },
    statRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: theme.spacing.md,
    },
    statLabel: {
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
    },
    statValue: {
      ...theme.typescale.titleMedium,
      color: theme.colors.primary,
      fontVariant: ['tabular-nums'],
    },
    rescanButton: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.xs,
      paddingVertical: theme.spacing.md,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.secondaryContainer,
    },
    rescanButtonPressed: {
      opacity: 0.8,
    },
    rescanButtonDisabled: {
      opacity: 0.5,
    },
    rescanLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onSecondaryContainer,
    },
  });

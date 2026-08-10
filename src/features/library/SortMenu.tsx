import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import type { TrackSort } from '../../types/track';
import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';

const OPTIONS: { value: TrackSort; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { value: 'title', label: 'Title', icon: 'text' },
  { value: 'artist', label: 'Artist', icon: 'person' },
  { value: 'album', label: 'Album', icon: 'disc' },
  { value: 'dateAdded', label: 'Recently added', icon: 'time' },
  { value: 'duration', label: 'Longest first', icon: 'hourglass' },
];

export function sortLabel(sort: TrackSort): string {
  return OPTIONS.find((option) => option.value === sort)?.label ?? 'Title';
}

/**
 * Sort picker, styled as an M3 bottom sheet.
 *
 * A plain `Modal` rather than a native action sheet, which differs between
 * platforms and would need another dependency.
 */
export function SortMenu({
  visible,
  current,
  onSelect,
  onClose,
}: {
  visible: boolean;
  current: TrackSort;
  onSelect: (sort: TrackSort) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Tapping the scrim dismisses; the sheet itself swallows the press. */}
      <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Dismiss sort options">
        <Pressable style={styles.sheet} onPress={() => {}}>
          {/* M3 drag handle. Decorative — the sheet isn't draggable. */}
          <View style={styles.handle} />
          <Text style={styles.heading}>Sort by</Text>

          {OPTIONS.map((option) => {
            const selected = option.value === current;
            return (
              <Pressable
                key={option.value}
                onPress={() => {
                  onSelect(option.value);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.optionSelected,
                  pressed && styles.optionPressed,
                ]}
                accessibilityRole="button"
                accessibilityState={{ selected }}
              >
                <Ionicons
                  name={option.icon}
                  size={20}
                  color={selected ? theme.colors.primary : theme.colors.onSurfaceVariant}
                />
                <Text style={[styles.optionLabel, selected && styles.optionLabelSelected]}>
                  {option.label}
                </Text>
                {selected ? (
                  <Ionicons name="checkmark" size={20} color={theme.colors.primary} />
                ) : null}
              </Pressable>
            );
          })}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    scrim: {
      flex: 1,
      backgroundColor: theme.colors.scrim,
      justifyContent: 'flex-end',
    },
    sheet: {
      backgroundColor: theme.colors.surfaceContainerHigh,
      // M3 gives bottom sheets the extra-large corner on the leading edge only.
      borderTopLeftRadius: theme.shape.extraLarge,
      borderTopRightRadius: theme.shape.extraLarge,
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.xxl,
      gap: theme.spacing.xs,
    },
    handle: {
      alignSelf: 'center',
      width: 32,
      height: 4,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.outlineVariant,
      marginBottom: theme.spacing.sm,
    },
    heading: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      textTransform: 'uppercase',
      letterSpacing: 1.2,
      paddingHorizontal: theme.spacing.md,
      marginBottom: theme.spacing.xs,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.shape.full,
    },
    optionSelected: {
      backgroundColor: theme.colors.primaryContainer,
    },
    optionPressed: {
      backgroundColor: theme.colors.surfaceContainerHighest,
    },
    optionLabel: {
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
      flex: 1,
    },
    optionLabelSelected: {
      color: theme.colors.primary,
      fontWeight: '600',
    },
  });

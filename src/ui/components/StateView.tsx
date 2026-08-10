import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, useTheme, type Theme } from '../theme';

type StateViewProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Lower-emphasis secondary action, e.g. "Open settings". */
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
};

/**
 * Full-screen message for the states a list can be in besides "has content":
 * permission needed, nothing found, or a failed scan.
 */
export function StateView({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: StateViewProps) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.container}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={34} color={theme.colors.onPrimaryContainer} />
      </View>

      <Text style={styles.title}>{title}</Text>
      {message ? <Text style={styles.message}>{message}</Text> : null}

      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
          accessibilityRole="button"
        >
          <Text style={styles.actionLabel}>{actionLabel}</Text>
        </Pressable>
      ) : null}

      {secondaryActionLabel && onSecondaryAction ? (
        <Pressable onPress={onSecondaryAction} style={styles.secondary} accessibilityRole="button">
          <Text style={styles.secondaryLabel}>{secondaryActionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xl,
      gap: theme.spacing.md,
    },
    iconCircle: {
      width: 80,
      height: 80,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
      marginBottom: theme.spacing.xs,
    },
    title: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    message: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    action: {
      marginTop: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
    },
    actionPressed: {
      opacity: 0.8,
    },
    actionLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onPrimary,
    },
    secondary: {
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
    },
    secondaryLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onSurfaceVariant,
    },
  });

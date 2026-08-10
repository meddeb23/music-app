import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { useThemedStyles, type Theme } from '../theme';

/**
 * Large title header for the top-level tabs, following M3's large-top-app-bar
 * proportions. `action` sits on the trailing edge, baseline-aligned with the
 * subtitle.
 */
export function ScreenHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string | null;
  action?: ReactNode;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.header}>
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {action}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'flex-end',
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.lg,
      paddingTop: theme.spacing.lg,
      paddingBottom: theme.spacing.md,
      gap: theme.spacing.md,
    },
    text: {
      flex: 1,
      gap: 2,
    },
    title: {
      ...theme.typescale.displaySmall,
      color: theme.colors.onSurface,
      // Tightened tracking — large type at default spacing reads loose.
      letterSpacing: -0.5,
    },
    subtitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
  });

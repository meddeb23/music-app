import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet } from 'react-native';

import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';

/**
 * Opens search. Lives on every library tab header, since "find that one song" is
 * the request that arrives from whichever screen you happen to be on.
 */
export function SearchButton() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={() => router.push('/search')}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel="Search your library"
    >
      <Ionicons name="search" size={20} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    button: {
      width: 44,
      height: 44,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    pressed: {
      opacity: 0.7,
    },
  });

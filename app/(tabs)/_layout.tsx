import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { StyleSheet, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TAB_BAR_HEIGHT, useTheme } from '../../src/ui/theme';
import type { Theme } from '../../src/ui/theme';

/**
 * Library tabs.
 *
 * The mini player is *not* here — it lives at the root layout so it also covers
 * the pushed album and artist screens. See `GlobalMiniPlayer`.
 *
 * Five destinations is Material 3's cap for a bottom navigation bar, which is
 * why Settings moved to a pushed route reached from the Songs header rather than
 * becoming a sixth tab.
 */
export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.onPrimaryContainer,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        tabBarStyle: {
          backgroundColor: theme.colors.surfaceContainer,
          borderTopColor: theme.colors.outlineVariant,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: TAB_BAR_HEIGHT + insets.bottom,
          paddingBottom: insets.bottom,
          paddingTop: theme.spacing.xs,
        },
        tabBarLabelStyle: theme.typescale.labelSmall,
        sceneStyle: { backgroundColor: theme.colors.surfaceContainerLowest },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Songs',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="musical-notes" color={color} focused={focused} theme={theme} />
          ),
        }}
      />
      <Tabs.Screen
        name="albums"
        options={{
          title: 'Albums',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="disc" color={color} focused={focused} theme={theme} />
          ),
        }}
      />
      <Tabs.Screen
        name="artists"
        options={{
          title: 'Artists',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="people" color={color} focused={focused} theme={theme} />
          ),
        }}
      />
      <Tabs.Screen
        name="folders"
        options={{
          title: 'Folders',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="folder" color={color} focused={focused} theme={theme} />
          ),
        }}
      />
      <Tabs.Screen
        name="playlists"
        options={{
          title: 'Playlists',
          tabBarIcon: ({ color, focused }) => (
            <TabIcon name="albums" color={color} focused={focused} theme={theme} />
          ),
        }}
      />
    </Tabs>
  );
}

/**
 * M3 navigation-bar icon: the active destination gets a filled pill behind its
 * icon, which is the signature of a Material 3 bottom bar.
 */
function TabIcon({
  name,
  color,
  focused,
  theme,
}: {
  name: keyof typeof Ionicons.glyphMap;
  /** React Navigation hands back `ColorValue`, not a plain string. */
  color: ColorValue;
  focused: boolean;
  theme: Theme;
}) {
  return (
    <View
      style={[
        styles.iconPill,
        focused && {
          backgroundColor: theme.colors.primaryContainer,
          borderRadius: theme.shape.full,
        },
      ]}
    >
      <Ionicons name={name} size={20} color={color} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    width: 56,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

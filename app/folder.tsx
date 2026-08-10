import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FolderContents } from '../src/features/folders/FolderContents';
import { breadcrumbs } from '../src/features/folders/folderTree';
import { useFolderTree } from '../src/features/folders/useFolderTree';
import { StateView } from '../src/ui/components/StateView';
import { useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { folderName } from '../src/utils/path';

/**
 * One folder's contents, with a breadcrumb trail.
 *
 * The trail starts at whichever root the folder sits under, not at the filesystem
 * root, so it matches the path the user actually navigated.
 */
export default function FolderScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ path?: string }>();

  const path = params.path ?? '';
  const { tree } = useFolderTree();

  const trail = tree ? breadcrumbs(tree, path) : [];
  const exists = tree?.nodes.has(path) ?? false;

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

        <Text style={styles.title} numberOfLines={1}>
          {folderName(path)}
        </Text>
      </View>

      {trail.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.crumbs}
        >
          {trail.map((node, index) => {
            const isLast = index === trail.length - 1;
            return (
              <View key={node.path} style={styles.crumbGroup}>
                <Pressable
                  onPress={() =>
                    isLast
                      ? undefined
                      : router.push({ pathname: '/folder', params: { path: node.path } })
                  }
                  disabled={isLast}
                  style={({ pressed }) => [pressed && !isLast && styles.pressed]}
                  accessibilityRole={isLast ? 'text' : 'button'}
                  accessibilityLabel={isLast ? undefined : `Go to ${node.name}`}
                >
                  <Text style={[styles.crumb, isLast && styles.crumbCurrent]}>{node.name}</Text>
                </Pressable>

                {!isLast ? (
                  <Ionicons
                    name="chevron-forward"
                    size={12}
                    color={theme.colors.onSurfaceFaint}
                  />
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {tree === null ? (
        <View style={styles.centred}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : exists ? (
        <FolderContents tree={tree} path={path} bottomInset={insets.bottom} />
      ) : (
        <StateView
          icon="folder-open-outline"
          title="Folder not found"
          message="It may have been removed or renamed since the last scan."
          actionLabel="Go back"
          onAction={() => router.back()}
        />
      )}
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
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    backButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    title: {
      ...theme.typescale.titleLarge,
      color: theme.colors.onSurface,
      flex: 1,
    },
    crumbs: {
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.md,
    },
    crumbGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
    },
    crumb: {
      ...theme.typescale.labelMedium,
      color: theme.colors.primary,
    },
    crumbCurrent: {
      color: theme.colors.onSurfaceVariant,
    },
    pressed: {
      opacity: 0.6,
    },
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

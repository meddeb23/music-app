import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FolderContents } from '../../src/features/folders/FolderContents';
import { useFolderTree } from '../../src/features/folders/useFolderTree';
import { useLibrary } from '../../src/features/library/LibraryProvider';
import { SearchButton } from '../../src/features/search/SearchButton';
import { LibraryStateView } from '../../src/features/library/LibraryStateView';
import { ScreenHeader } from '../../src/ui/components/ScreenHeader';
import { useTheme, useThemedStyles, type Theme } from '../../src/ui/theme';
import { displayPath, folderName } from '../../src/utils/path';
import { formatDuration } from '../../src/utils/format';

/**
 * Folders tab — the device's own organisation, rather than the app's.
 *
 * With one root (the usual case) this renders that folder's contents directly, so
 * the tab lands you somewhere useful instead of making you tap through
 * `/storage` → `/emulated` → `/0`. With music on more than one volume it lists
 * the roots to choose from.
 */
export default function FoldersScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const { status, tracks } = useLibrary();
  const { tree } = useFolderTree();

  const hasLibrary = status === 'ready' && tracks.length > 0;
  const singleRoot = tree && tree.roots.length === 1 ? tree.roots[0]! : null;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        title="Folders"
        subtitle={singleRoot ? displayPath(singleRoot) : hasLibrary ? 'Browse by location' : null}
        action={<SearchButton />}
      />

      <View style={styles.content}>
        <LibraryStateView emptyMessage="Once we find music on this device, its folders will appear here." />

        {hasLibrary && tree === null ? (
          <View style={styles.centred}>
            <ActivityIndicator color={theme.colors.primary} />
          </View>
        ) : null}

        {hasLibrary && tree !== null && tree.roots.length === 0 ? (
          <View style={styles.centred}>
            <Text style={styles.note}>
              No folder information available for this library.
            </Text>
          </View>
        ) : null}

        {hasLibrary && tree !== null && singleRoot ? (
          <FolderContents tree={tree} path={singleRoot} />
        ) : null}

        {hasLibrary && tree !== null && tree.roots.length > 1 ? (
          <View style={styles.rootList}>
            {tree.roots.map((root) => {
              const node = tree.nodes.get(root);
              return (
                <Pressable
                  key={root}
                  onPress={() => router.push({ pathname: '/folder', params: { path: root } })}
                  style={({ pressed }) => [styles.rootRow, pressed && styles.rootRowPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${displayPath(root)}`}
                >
                  <View style={styles.rootIcon}>
                    <Ionicons
                      name="phone-portrait"
                      size={20}
                      color={theme.colors.onPrimaryContainer}
                    />
                  </View>
                  <View style={styles.rootText}>
                    <Text numberOfLines={1} style={styles.rootName}>
                      {folderName(root)}
                    </Text>
                    <Text numberOfLines={1} style={styles.rootMeta}>
                      {node?.totalTrackCount ?? 0} tracks ·{' '}
                      {formatDuration(node?.totalDuration ?? 0)}
                    </Text>
                  </View>
                  <Ionicons
                    name="chevron-forward"
                    size={18}
                    color={theme.colors.onSurfaceFaint}
                  />
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.surfaceContainerLowest,
    },
    content: {
      flex: 1,
    },
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xl,
    },
    note: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    rootList: {
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.xs,
    },
    rootRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.sm,
      borderRadius: theme.shape.large,
    },
    rootRowPressed: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    rootIcon: {
      width: 46,
      height: 46,
      borderRadius: theme.shape.medium,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
    },
    rootText: {
      flex: 1,
      gap: 1,
    },
    rootName: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    rootMeta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
  });

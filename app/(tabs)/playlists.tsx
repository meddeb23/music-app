import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaylistDialog } from '../../src/features/playlists/PlaylistDialog';
import { SearchButton } from '../../src/features/search/SearchButton';
import { AUTO_PLAYLISTS } from '../../src/features/playlists/autoPlaylists';
import {
  createPlaylist,
  getAutoPlaylistCounts,
  getPlaylists,
} from '../../src/services/db/playlistRepository';
import type { Playlist } from '../../src/types/track';
import { Artwork } from '../../src/ui/components/Artwork';
import { ScreenHeader } from '../../src/ui/components/ScreenHeader';
import {
  MINI_PLAYER_HEIGHT,
  useTheme,
  useThemedStyles,
  type Theme,
} from '../../src/ui/theme';
import { formatDuration } from '../../src/utils/format';

export default function PlaylistsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [counts, setCounts] = useState({ favourites: 0, mostPlayed: 0, recentlyPlayed: 0 });
  const [dialogVisible, setDialogVisible] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [rows, autoCounts] = await Promise.all([getPlaylists(), getAutoPlaylistCounts()]);
      setPlaylists(rows);
      setCounts(autoCounts);
    } catch {
      // Leave whatever is on screen; the next focus will retry.
    }
  }, []);

  // Reload on focus rather than mount: playlists change from the track menu and
  // the detail screen, both of which return here.
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  const handleCreate = useCallback(
    (name: string, description: string) => {
      setDialogVisible(false);
      void (async () => {
        const id = await createPlaylist(name, description);
        await reload();
        router.push({ pathname: '/playlist', params: { id: String(id) } });
      })();
    },
    [reload, router],
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScreenHeader
        title="Playlists"
        subtitle={
          playlists.length > 0
            ? `${playlists.length} ${playlists.length === 1 ? 'playlist' : 'playlists'}`
            : null
        }
        action={
          <View style={styles.headerActions}>
            <SearchButton />
            <Pressable
              onPress={() => setDialogVisible(true)}
              style={({ pressed }) => [styles.createButton, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="Create playlist"
            >
              <Ionicons name="add" size={24} color={theme.colors.onPrimary} />
            </Pressable>
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: MINI_PLAYER_HEIGHT + theme.spacing.xxl },
        ]}
      >
        <Text style={styles.sectionLabel}>Made for you</Text>
        <View style={styles.autoGrid}>
          {AUTO_PLAYLISTS.map((auto) => {
            const count =
              auto.id === 'favourites'
                ? counts.favourites
                : auto.id === 'mostPlayed'
                  ? counts.mostPlayed
                  : auto.id === 'recentlyPlayed'
                    ? counts.recentlyPlayed
                    : null;

            return (
              <Pressable
                key={auto.id}
                onPress={() =>
                  router.push({ pathname: '/playlist', params: { auto: auto.id } })
                }
                style={({ pressed }) => [styles.autoCard, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`${auto.name}. ${auto.description}.`}
              >
                <View style={styles.autoIcon}>
                  <Ionicons name={auto.icon} size={20} color={theme.colors.onPrimaryContainer} />
                </View>
                <Text style={styles.autoName} numberOfLines={1}>
                  {auto.name}
                </Text>
                <Text style={styles.autoMeta} numberOfLines={1}>
                  {count !== null ? `${count} ${count === 1 ? 'track' : 'tracks'}` : auto.description}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionLabel}>Your playlists</Text>

        {playlists.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="albums-outline" size={28} color={theme.colors.onSurfaceVariant} />
            <Text style={styles.emptyTitle}>No playlists yet</Text>
            <Text style={styles.emptyMessage}>
              Tap + to make one, or long-press any track and choose “Add to playlist”.
            </Text>
          </View>
        ) : (
          <View style={styles.list}>
            {playlists.map((playlist) => (
              <Pressable
                key={playlist.id}
                onPress={() =>
                  router.push({ pathname: '/playlist', params: { id: String(playlist.id) } })
                }
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                accessibilityRole="button"
                accessibilityLabel={`${playlist.name}, ${playlist.trackCount} tracks`}
              >
                <Artwork
                  size={52}
                  uri={playlist.artworkUri}
                  seed={`playlist:${playlist.id}`}
                  radius={theme.shape.medium}
                />

                <View style={styles.rowText}>
                  <Text numberOfLines={1} style={styles.rowTitle}>
                    {playlist.name}
                  </Text>
                  <Text numberOfLines={1} style={styles.rowMeta}>
                    {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
                    {playlist.trackCount > 0 ? ` · ${formatDuration(playlist.totalDuration)}` : ''}
                  </Text>
                </View>

                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.colors.onSurfaceFaint}
                />
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      <PlaylistDialog
        visible={dialogVisible}
        mode="create"
        onSubmit={handleCreate}
        onCancel={() => setDialogVisible(false)}
      />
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
      paddingHorizontal: theme.spacing.lg,
      gap: theme.spacing.sm,
    },
    headerActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
    },
    createButton: {
      width: 48,
      height: 48,
      borderRadius: theme.shape.large,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primary,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.4,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    sectionLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.primary,
      textTransform: 'uppercase',
      letterSpacing: 1.2,
      marginTop: theme.spacing.md,
      marginBottom: theme.spacing.xs,
    },
    autoGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: theme.spacing.sm,
    },
    autoCard: {
      // Two per row, accounting for the gap between them.
      width: '48.5%',
      backgroundColor: theme.colors.surfaceContainer,
      borderRadius: theme.shape.large,
      padding: theme.spacing.md,
      gap: theme.spacing.xs,
    },
    autoIcon: {
      width: 36,
      height: 36,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
      marginBottom: theme.spacing.xs,
    },
    autoName: {
      ...theme.typescale.titleSmall,
      color: theme.colors.onSurface,
    },
    autoMeta: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
    },
    list: {
      gap: theme.spacing.xs,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.sm,
      borderRadius: theme.shape.large,
    },
    rowPressed: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    rowTitle: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    rowMeta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    emptyCard: {
      alignItems: 'center',
      gap: theme.spacing.xs,
      backgroundColor: theme.colors.surfaceContainer,
      borderRadius: theme.shape.large,
      padding: theme.spacing.xl,
    },
    emptyTitle: {
      ...theme.typescale.titleMedium,
      color: theme.colors.onSurface,
    },
    emptyMessage: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.7,
    },
  });

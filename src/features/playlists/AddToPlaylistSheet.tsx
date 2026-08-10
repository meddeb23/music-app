import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  addTracksToPlaylist,
  createPlaylist,
  getPlaylists,
} from '../../services/db/playlistRepository';
import type { Playlist, Track } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';
import { PlaylistDialog } from './PlaylistDialog';

/**
 * Picker for adding tracks to a playlist, as an M3 bottom sheet.
 *
 * Takes an array so the same sheet serves one track from a long-press and a whole
 * album or artist from a detail screen.
 */
export function AddToPlaylistSheet({
  tracks,
  onClose,
  onAdded,
}: {
  /** Tracks to add, or null to keep the sheet closed. */
  tracks: Track[] | null;
  onClose: () => void;
  /** Called after a successful add, with a message worth surfacing. */
  onAdded?: (message: string) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [createVisible, setCreateVisible] = useState(false);

  const isOpen = tracks !== null;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    void (async () => {
      try {
        const rows = await getPlaylists();
        if (!cancelled) setPlaylists(rows);
      } catch {
        if (!cancelled) setPlaylists([]);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const label = tracks
    ? tracks.length === 1
      ? `“${tracks[0]!.title}”`
      : `${tracks.length} tracks`
    : '';

  const addTo = useCallback(
    (playlist: Playlist) => {
      if (!tracks) return;
      const ids = tracks.map((track) => track.id);
      onClose();
      void (async () => {
        await addTracksToPlaylist(playlist.id, ids);
        onAdded?.(`Added ${ids.length === 1 ? '1 track' : `${ids.length} tracks`} to ${playlist.name}`);
      })();
    },
    [onAdded, onClose, tracks],
  );

  const createAndAdd = useCallback(
    (name: string, description: string) => {
      if (!tracks) return;
      const ids = tracks.map((track) => track.id);
      setCreateVisible(false);
      onClose();
      void (async () => {
        const id = await createPlaylist(name, description);
        await addTracksToPlaylist(id, ids);
        onAdded?.(`Created ${name} with ${ids.length === 1 ? '1 track' : `${ids.length} tracks`}`);
      })();
    },
    [onAdded, onClose, tracks],
  );

  if (!isOpen) return null;

  return (
    <>
      <Modal visible transparent animationType="fade" onRequestClose={onClose}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Dismiss">
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.handle} />

            <Text style={styles.title}>Add to playlist</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {label}
            </Text>

            <Pressable
              onPress={() => setCreateVisible(true)}
              style={({ pressed }) => [styles.newRow, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityLabel="New playlist"
            >
              <View style={styles.newIcon}>
                <Ionicons name="add" size={22} color={theme.colors.onPrimaryContainer} />
              </View>
              <Text style={styles.newLabel}>New playlist</Text>
            </Pressable>

            {playlists.length > 0 ? (
              // Bounded height so a long list scrolls rather than pushing the
              // sheet off the top of the screen.
              <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
                {playlists.map((playlist) => (
                  <Pressable
                    key={playlist.id}
                    onPress={() => addTo(playlist)}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Add to ${playlist.name}`}
                  >
                    <Artwork
                      size={40}
                      uri={playlist.artworkUri}
                      seed={`playlist:${playlist.id}`}
                    />
                    <View style={styles.rowText}>
                      <Text numberOfLines={1} style={styles.rowTitle}>
                        {playlist.name}
                      </Text>
                      <Text numberOfLines={1} style={styles.rowMeta}>
                        {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
            ) : (
              <Text style={styles.empty}>No playlists yet — create your first above.</Text>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <PlaylistDialog
        visible={createVisible}
        mode="create"
        onSubmit={createAndAdd}
        onCancel={() => setCreateVisible(false)}
      />
    </>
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
      borderTopLeftRadius: theme.shape.extraLarge,
      borderTopRightRadius: theme.shape.extraLarge,
      paddingHorizontal: theme.spacing.md,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.xxl,
    },
    handle: {
      alignSelf: 'center',
      width: 32,
      height: 4,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.outlineVariant,
      marginBottom: theme.spacing.md,
    },
    title: {
      ...theme.typescale.titleLarge,
      color: theme.colors.onSurface,
      paddingHorizontal: theme.spacing.sm,
    },
    subtitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      paddingHorizontal: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    newRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.sm,
      borderRadius: theme.shape.large,
    },
    newIcon: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.medium,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
    },
    newLabel: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.primary,
    },
    list: {
      maxHeight: 320,
      marginTop: theme.spacing.xs,
    },
    listContent: {
      gap: 2,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      padding: theme.spacing.sm,
      borderRadius: theme.shape.large,
    },
    rowText: {
      flex: 1,
      gap: 1,
    },
    rowTitle: {
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
    },
    rowMeta: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
    },
    empty: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      padding: theme.spacing.md,
    },
    pressed: {
      opacity: 0.7,
    },
  });

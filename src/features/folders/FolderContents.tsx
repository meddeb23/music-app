import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { playerService } from '../../services/audio/PlayerService';
import { getFolderTracks, getFolderTracksRecursive } from '../../services/db/folderRepository';
import type { Track } from '../../types/track';
import { StateView } from '../../ui/components/StateView';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../../ui/theme';
import { formatDuration } from '../../utils/format';
import { displayPath } from '../../utils/path';
import { TrackRow } from '../library/TrackRow';
import { TrackActionsSheet } from '../player/TrackActionsSheet';
import { useIsPlaying, useNowPlayingId } from '../player/usePlayer';
import { AddToPlaylistSheet } from '../playlists/AddToPlaylistSheet';
import { childNodes, type FolderTree } from './folderTree';

/** Subfolder rows come first, then the tracks sitting directly in this folder. */
type Row =
  | { kind: 'folder'; key: string; path: string; name: string; trackCount: number; duration: number }
  | { kind: 'track'; key: string; track: Track };

/**
 * The contents of one folder: its subfolders, then its own tracks.
 *
 * Shared by the Folders tab (rendering the root) and the folder detail screen, so
 * browsing looks identical at every depth.
 */
export function FolderContents({
  tree,
  path,
  bottomInset = 0,
}: {
  tree: FolderTree;
  path: string;
  /** Safe-area inset to add below the list, for pushed screens. */
  bottomInset?: number;
}) {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  const [playlistTargets, setPlaylistTargets] = useState<Track[] | null>(null);

  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();

  const node = tree.nodes.get(path);
  const folders = childNodes(tree, path);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const rows = await getFolderTracks(path).catch(() => [] as Track[]);
      if (!cancelled) setTracks(rows);
    })();

    return () => {
      cancelled = true;
    };
  }, [path]);

  const source = `Folder · ${displayPath(path)}`;

  const handleTrackPress = useCallback(
    (track: Track) => {
      if (!tracks) return;
      const index = tracks.findIndex((candidate) => candidate.id === track.id);
      void playerService.playQueue(tracks, index < 0 ? 0 : index, { source });
    },
    [source, tracks],
  );

  /**
   * Plays everything in this folder *and* its subfolders — the useful reading of
   * "play this folder" when music is organised by album directories.
   */
  const playFolder = useCallback(
    (shuffle: boolean) => {
      void (async () => {
        const all = await getFolderTracksRecursive(path).catch(() => [] as Track[]);
        if (all.length === 0) return;
        if (shuffle) await playerService.shuffleAll(all, source);
        else await playerService.playQueue(all, 0, { source, shuffle: false });
      })();
    },
    [path, source],
  );

  const addFolderToPlaylist = useCallback(() => {
    void (async () => {
      const all = await getFolderTracksRecursive(path).catch(() => [] as Track[]);
      if (all.length > 0) setPlaylistTargets(all);
    })();
  }, [path]);

  if (tracks === null) {
    return (
      <View style={styles.centred}>
        <ActivityIndicator color={theme.colors.primary} />
      </View>
    );
  }

  const rows: Row[] = [
    ...folders.map((child) => ({
      kind: 'folder' as const,
      key: `folder:${child.path}`,
      path: child.path,
      name: child.name,
      trackCount: child.totalTrackCount,
      duration: child.totalDuration,
    })),
    ...tracks.map((track) => ({ kind: 'track' as const, key: track.id, track })),
  ];

  const totalTracks = node?.totalTrackCount ?? tracks.length;

  return (
    <>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.key}
        renderItem={({ item }) =>
          item.kind === 'folder' ? (
            <Pressable
              onPress={() => router.push({ pathname: '/folder', params: { path: item.path } })}
              style={({ pressed }) => [styles.folderRow, pressed && styles.folderRowPressed]}
              accessibilityRole="button"
              accessibilityLabel={`Open folder ${item.name}, ${item.trackCount} tracks`}
            >
              <View style={styles.folderIcon}>
                <Ionicons name="folder" size={20} color={theme.colors.onPrimaryContainer} />
              </View>

              <View style={styles.folderText}>
                <Text numberOfLines={1} style={styles.folderName}>
                  {item.name}
                </Text>
                <Text numberOfLines={1} style={styles.folderMeta}>
                  {item.trackCount} {item.trackCount === 1 ? 'track' : 'tracks'} ·{' '}
                  {formatDuration(item.duration)}
                </Text>
              </View>

              <Ionicons name="chevron-forward" size={18} color={theme.colors.onSurfaceFaint} />
            </Pressable>
          ) : (
            <TrackRow
              track={item.track}
              isCurrent={item.track.id === currentTrackId}
              isPlaying={isPlaying}
              onPress={handleTrackPress}
              onLongPress={setActionTrack}
            />
          )
        }
        contentContainerStyle={{
          paddingBottom: MINI_PLAYER_HEIGHT + bottomInset + theme.spacing.xl,
        }}
        ListHeaderComponent={
          totalTracks > 0 ? (
            <View style={styles.actions}>
              <Pressable
                onPress={() => playFolder(false)}
                style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Play this folder including subfolders"
              >
                <Ionicons name="play" size={18} color={theme.colors.onPrimary} />
                <Text style={styles.playLabel}>Play all</Text>
              </Pressable>

              <Pressable
                onPress={() => playFolder(true)}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Shuffle this folder including subfolders"
              >
                <Ionicons name="shuffle" size={20} color={theme.colors.onSecondaryContainer} />
              </Pressable>

              <Pressable
                onPress={addFolderToPlaylist}
                style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Add this folder to a playlist"
              >
                <Ionicons name="add" size={22} color={theme.colors.onSecondaryContainer} />
              </Pressable>
            </View>
          ) : null
        }
        ListEmptyComponent={
          <StateView
            icon="folder-open-outline"
            title="Nothing here"
            message="This folder has no music in it."
          />
        }
      />

      <TrackActionsSheet
        track={actionTrack}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(track) => setPlaylistTargets([track])}
      />

      <AddToPlaylistSheet tracks={playlistTargets} onClose={() => setPlaylistTargets(null)} />
    </>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.md,
    },
    playButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
    },
    playLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onPrimary,
    },
    circleButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.secondaryContainer,
    },
    pressed: {
      opacity: 0.75,
    },
    folderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.md,
    },
    folderRowPressed: {
      backgroundColor: theme.colors.surfaceContainer,
    },
    folderIcon: {
      width: 46,
      height: 46,
      borderRadius: theme.shape.medium,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
    },
    folderText: {
      flex: 1,
      gap: 1,
    },
    folderName: {
      ...theme.typescale.bodyLarge,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    folderMeta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
  });

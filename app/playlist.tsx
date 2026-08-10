import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TrackRow } from '../src/features/library/TrackRow';
import { TrackActionsSheet } from '../src/features/player/TrackActionsSheet';
import { AddToPlaylistSheet } from '../src/features/playlists/AddToPlaylistSheet';
import { useIsPlaying, useNowPlayingId } from '../src/features/player/usePlayer';
import { ConfirmDialog, PlaylistDialog } from '../src/features/playlists/PlaylistDialog';
import { getAutoPlaylist } from '../src/features/playlists/autoPlaylists';
import { playerService } from '../src/services/audio/PlayerService';
import {
  deletePlaylist,
  getPlaylist,
  getPlaylistTracks,
  movePlaylistTrack,
  removeTrackAtPosition,
  renamePlaylist,
} from '../src/services/db/playlistRepository';
import type { Playlist, Track } from '../src/types/track';
import { Artwork } from '../src/ui/components/Artwork';
import { StateView } from '../src/ui/components/StateView';
import { MINI_PLAYER_HEIGHT, useTheme, useThemedStyles, type Theme } from '../src/ui/theme';
import { formatDuration } from '../src/utils/format';

const ARTWORK_SIZE = 156;

/**
 * Playlist detail, for both user playlists (`?id=`) and auto playlists
 * (`?auto=`).
 *
 * One screen rather than two because everything except editing is identical; the
 * editing affordances simply don't render for auto playlists, which have no rows
 * to reorder and no name to change.
 */
export default function PlaylistScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const params = useLocalSearchParams<{ id?: string; auto?: string }>();

  const autoPlaylist = params.auto ? getAutoPlaylist(params.auto) : null;
  const playlistId = params.id ? Number.parseInt(params.id, 10) : null;
  const isEditable = playlistId !== null && !autoPlaylist;

  const [playlist, setPlaylist] = useState<Playlist | null>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [actionTrack, setActionTrack] = useState<Track | null>(null);
  /** Tracks queued for the playlist picker, or null when it's closed. */
  const [playlistTargets, setPlaylistTargets] = useState<Track[] | null>(null);
  const [renameVisible, setRenameVisible] = useState(false);
  const [deleteVisible, setDeleteVisible] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const currentTrackId = useNowPlayingId();
  const isPlaying = useIsPlaying();

  /**
   * Fetches without touching state, so nothing is set synchronously inside the
   * effect below — that would cascade renders, and React's lint rules rightly
   * flag it.
   */
  const fetchData = useCallback(async (): Promise<{
    playlist: Playlist | null;
    tracks: Track[];
  }> => {
    try {
      if (autoPlaylist) {
        return { playlist: null, tracks: await autoPlaylist.load() };
      }
      if (playlistId === null || Number.isNaN(playlistId)) {
        return { playlist: null, tracks: [] };
      }
      const [meta, rows] = await Promise.all([
        getPlaylist(playlistId),
        getPlaylistTracks(playlistId),
      ]);
      return { playlist: meta, tracks: rows };
    } catch {
      return { playlist: null, tracks: [] };
    }
  }, [autoPlaylist, playlistId]);

  const load = useCallback(async () => {
    const data = await fetchData();
    setPlaylist(data.playlist);
    setTracks(data.tracks);
  }, [fetchData]);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const data = await fetchData();
      if (cancelled) return;
      setPlaylist(data.playlist);
      setTracks(data.tracks);
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchData]);

  const name = autoPlaylist?.name ?? playlist?.name ?? 'Playlist';
  const source = `Playlist · ${name}`;

  const handleTrackPress = useCallback(
    (track: Track) => {
      if (!tracks) return;
      const index = tracks.findIndex((candidate) => candidate.id === track.id);
      void playerService.playQueue(tracks, index < 0 ? 0 : index, { source });
    },
    [source, tracks],
  );

  const playAll = useCallback(() => {
    if (tracks && tracks.length > 0) {
      void playerService.playQueue(tracks, 0, { source, shuffle: false });
    }
  }, [source, tracks]);

  const shufflePlaylist = useCallback(() => {
    if (tracks && tracks.length > 0) void playerService.shuffleAll(tracks, source);
  }, [source, tracks]);

  const handleRemove = useCallback(
    (position: number) => {
      if (playlistId === null) return;
      void (async () => {
        await removeTrackAtPosition(playlistId, position);
        await load();
      })();
    },
    [load, playlistId],
  );

  const handleMove = useCallback(
    (from: number, to: number) => {
      if (playlistId === null) return;
      void (async () => {
        await movePlaylistTrack(playlistId, from, to);
        await load();
      })();
    },
    [load, playlistId],
  );

  const totalDuration = (tracks ?? []).reduce((sum, track) => sum + track.duration, 0);
  const artworkUri = tracks?.find((track) => track.artworkUri)?.artworkUri ?? null;
  const count = tracks?.length ?? 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          hitSlop={12}
          style={styles.iconButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={26} color={theme.colors.onSurface} />
        </Pressable>

        {isEditable && count > 0 ? (
          <View style={styles.topBarActions}>
            <Pressable
              onPress={() => setIsEditing((editing) => !editing)}
              hitSlop={12}
              style={styles.iconButton}
              accessibilityRole="button"
              accessibilityLabel={isEditing ? 'Done editing' : 'Edit playlist order'}
              accessibilityState={{ selected: isEditing }}
            >
              <Ionicons
                name={isEditing ? 'checkmark' : 'swap-vertical'}
                size={22}
                color={isEditing ? theme.colors.primary : theme.colors.onSurface}
              />
            </Pressable>
          </View>
        ) : null}
      </View>

      {tracks === null ? (
        <View style={styles.centred}>
          <ActivityIndicator color={theme.colors.primary} />
        </View>
      ) : (
        <FlatList
          data={tracks}
          keyExtractor={(track, index) => `${track.id}:${index}`}
          renderItem={({ item, index }) =>
            isEditing ? (
              <EditableRow
                track={item}
                index={index}
                isFirst={index === 0}
                isLast={index === count - 1}
                onMove={handleMove}
                onRemove={handleRemove}
              />
            ) : (
              <TrackRow
                track={item}
                isCurrent={item.id === currentTrackId}
                isPlaying={isPlaying}
                onPress={handleTrackPress}
                onLongPress={setActionTrack}
              />
            )
          }
          contentContainerStyle={{
            paddingBottom: MINI_PLAYER_HEIGHT + insets.bottom + theme.spacing.xl,
          }}
          ListHeaderComponent={
            <View style={styles.header}>
              <View style={styles.artworkWrap}>
                {autoPlaylist && !artworkUri ? (
                  <View style={styles.autoArtwork}>
                    <Ionicons
                      name={autoPlaylist.icon}
                      size={56}
                      color={theme.colors.onPrimaryContainer}
                    />
                  </View>
                ) : (
                  <Artwork
                    size={ARTWORK_SIZE}
                    uri={artworkUri}
                    seed={`playlist:${params.auto ?? params.id ?? ''}`}
                    radius={theme.shape.extraLarge}
                  />
                )}
              </View>

              <Text style={styles.name} numberOfLines={2}>
                {name}
              </Text>
              {autoPlaylist ? (
                <Text style={styles.description}>{autoPlaylist.description}</Text>
              ) : playlist?.description ? (
                <Text style={styles.description}>{playlist.description}</Text>
              ) : null}
              <Text style={styles.meta}>
                {count} {count === 1 ? 'track' : 'tracks'}
                {count > 0 ? ` · ${formatDuration(totalDuration)}` : ''}
              </Text>

              {count > 0 ? (
                <View style={styles.actions}>
                  <Pressable
                    onPress={playAll}
                    style={({ pressed }) => [styles.playAll, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Play ${name}`}
                  >
                    <Ionicons name="play" size={20} color={theme.colors.onPrimary} />
                    <Text style={styles.playAllLabel}>Play</Text>
                  </Pressable>

                  <Pressable
                    onPress={shufflePlaylist}
                    style={({ pressed }) => [styles.circleButton, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Shuffle ${name}`}
                  >
                    <Ionicons name="shuffle" size={20} color={theme.colors.onSecondaryContainer} />
                  </Pressable>
                </View>
              ) : null}

              {isEditable ? (
                <View style={styles.manageRow}>
                  <Pressable
                    onPress={() => setRenameVisible(true)}
                    style={({ pressed }) => [styles.manageButton, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Rename playlist"
                  >
                    <Ionicons
                      name="pencil"
                      size={16}
                      color={theme.colors.onSurfaceVariant}
                    />
                    <Text style={styles.manageLabel}>Rename</Text>
                  </Pressable>

                  <Pressable
                    onPress={() => setDeleteVisible(true)}
                    style={({ pressed }) => [styles.manageButton, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Delete playlist"
                  >
                    <Ionicons name="trash-outline" size={16} color={theme.colors.error} />
                    <Text style={[styles.manageLabel, styles.deleteLabel]}>Delete</Text>
                  </Pressable>
                </View>
              ) : null}

              {isEditing ? (
                <Text style={styles.editingHint}>
                  Use the arrows to reorder, or ✕ to remove a track.
                </Text>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <StateView
              icon={autoPlaylist ? autoPlaylist.icon : 'add-circle-outline'}
              title={autoPlaylist ? 'Nothing here yet' : 'This playlist is empty'}
              message={
                autoPlaylist
                  ? 'Keep listening and this will fill up.'
                  : 'Long-press any track and choose “Add to playlist”.'
              }
            />
          }
        />
      )}

      <TrackActionsSheet
        track={actionTrack}
        onClose={() => setActionTrack(null)}
        onAddToPlaylist={(track) => setPlaylistTargets([track])}
      />

      <AddToPlaylistSheet
        tracks={playlistTargets}
        onClose={() => setPlaylistTargets(null)}
      />

      <PlaylistDialog
        visible={renameVisible}
        mode="rename"
        initialName={playlist?.name ?? ''}
        initialDescription={playlist?.description ?? ''}
        onSubmit={(newName, newDescription) => {
          setRenameVisible(false);
          if (playlistId === null) return;
          void (async () => {
            await renamePlaylist(playlistId, newName, newDescription);
            await load();
          })();
        }}
        onCancel={() => setRenameVisible(false)}
      />

      <ConfirmDialog
        visible={deleteVisible}
        title="Delete playlist?"
        message={`“${name}” will be removed. The tracks themselves stay on your device.`}
        onConfirm={() => {
          setDeleteVisible(false);
          if (playlistId === null) return;
          void (async () => {
            await deletePlaylist(playlistId);
            router.back();
          })();
        }}
        onCancel={() => setDeleteVisible(false)}
      />
    </View>
  );
}

/**
 * A row in edit mode: reorder and remove controls instead of playback.
 *
 * Move controls rather than dragging, matching the Up Next screen — a drag
 * library would pull in `reanimated` and `gesture-handler`, both native.
 */
function EditableRow({
  track,
  index,
  isFirst,
  isLast,
  onMove,
  onRemove,
}: {
  track: Track;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  onMove: (from: number, to: number) => void;
  onRemove: (position: number) => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.editRow}>
      <Artwork size={40} uri={track.artworkUri} seed={track.id} />

      <View style={styles.editText}>
        <Text numberOfLines={1} style={styles.editTitle}>
          {track.title}
        </Text>
        <Text numberOfLines={1} style={styles.editArtist}>
          {track.artist ?? 'Unknown artist'}
        </Text>
      </View>

      <Pressable
        onPress={() => onMove(index, index - 1)}
        disabled={isFirst}
        hitSlop={8}
        style={styles.editAction}
        accessibilityRole="button"
        accessibilityLabel={`Move ${track.title} up`}
      >
        <Ionicons
          name="chevron-up"
          size={18}
          color={isFirst ? theme.colors.onSurfaceFaint : theme.colors.onSurfaceVariant}
        />
      </Pressable>

      <Pressable
        onPress={() => onMove(index, index + 1)}
        disabled={isLast}
        hitSlop={8}
        style={styles.editAction}
        accessibilityRole="button"
        accessibilityLabel={`Move ${track.title} down`}
      >
        <Ionicons
          name="chevron-down"
          size={18}
          color={isLast ? theme.colors.onSurfaceFaint : theme.colors.onSurfaceVariant}
        />
      </Pressable>

      <Pressable
        onPress={() => onRemove(index)}
        hitSlop={8}
        style={styles.editAction}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${track.title} from playlist`}
      >
        <Ionicons name="close" size={18} color={theme.colors.error} />
      </Pressable>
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
      justifyContent: 'space-between',
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    topBarActions: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    iconButton: {
      width: 40,
      height: 40,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.surfaceContainer,
    },
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    header: {
      alignItems: 'center',
      paddingHorizontal: theme.spacing.lg,
      paddingBottom: theme.spacing.lg,
      gap: theme.spacing.xs,
    },
    artworkWrap: {
      borderRadius: theme.shape.extraLarge,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.3,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
      marginBottom: theme.spacing.md,
    },
    autoArtwork: {
      width: ARTWORK_SIZE,
      height: ARTWORK_SIZE,
      borderRadius: theme.shape.extraLarge,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.primaryContainer,
    },
    name: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
      textAlign: 'center',
    },
    description: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    meta: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceFaint,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.md,
    },
    playAll: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.sm,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.xxl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
      shadowColor: theme.colors.primary,
      shadowOpacity: 0.4,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 0 },
      elevation: 8,
    },
    playAllLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onPrimary,
    },
    circleButton: {
      width: 48,
      height: 48,
      borderRadius: theme.shape.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.colors.secondaryContainer,
    },
    manageRow: {
      flexDirection: 'row',
      gap: theme.spacing.md,
      marginTop: theme.spacing.md,
    },
    manageButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.xs,
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.shape.full,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.outline,
    },
    manageLabel: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    deleteLabel: {
      color: theme.colors.error,
    },
    editingHint: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
      marginTop: theme.spacing.md,
      textAlign: 'center',
    },
    pressed: {
      opacity: 0.75,
    },
    editRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingLeft: theme.spacing.lg,
      paddingRight: theme.spacing.sm,
      paddingVertical: theme.spacing.sm,
    },
    editText: {
      flex: 1,
      gap: 1,
    },
    editTitle: {
      ...theme.typescale.bodyMedium,
      fontWeight: '500',
      color: theme.colors.onSurface,
    },
    editArtist: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceVariant,
    },
    editAction: {
      width: 32,
      height: 40,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });

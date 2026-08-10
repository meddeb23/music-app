import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { playerService } from '../../services/audio/PlayerService';
import { isFavourite, toggleFavourite } from '../../services/db/playlistRepository';
import { UNKNOWN_ARTIST, type Track } from '../../types/track';
import { Artwork } from '../../ui/components/Artwork';
import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';
import { formatDuration } from '../../utils/format';

type Action = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  run: () => void;
  /** Hidden when the track lacks the data the action needs. */
  available?: boolean;
};

/**
 * Long-press menu for a track, as an M3 bottom sheet.
 *
 * Rendered by whichever screen owns the list, so the sheet is mounted once per
 * screen rather than once per row.
 */
export function TrackActionsSheet({
  track,
  onClose,
  onAddToPlaylist,
}: {
  /** The track to act on, or null to keep the sheet closed. */
  track: Track | null;
  onClose: () => void;
  /**
   * Asks the owning screen to open the playlist picker. Handled there rather than
   * here because stacking one `Modal` inside another is unreliable on Android.
   */
  onAddToPlaylist?: (track: Track) => void;
}) {
  const router = useRouter();
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const [favourite, setFavourite] = useState(false);

  // Read the favourite state when the sheet opens for a given track.
  useEffect(() => {
    if (!track) return;
    let cancelled = false;

    void (async () => {
      const state = await isFavourite(track.id);
      if (!cancelled) setFavourite(state);
    })();

    return () => {
      cancelled = true;
    };
  }, [track]);

  // Hooks must run unconditionally, so bail out after them.
  if (!track) return null;

  const close = () => onClose();

  const actions: Action[] = [
    {
      key: 'favourite',
      label: favourite ? 'Remove from favourites' : 'Add to favourites',
      icon: favourite ? 'heart-dislike' : 'heart',
      run: () => {
        // Flip locally for immediate feedback; the write can't meaningfully fail.
        setFavourite(!favourite);
        void toggleFavourite(track.id);
        close();
      },
    },
    {
      key: 'addToPlaylist',
      label: 'Add to playlist',
      icon: 'add-circle',
      available: Boolean(onAddToPlaylist),
      run: () => {
        close();
        onAddToPlaylist?.(track);
      },
    },
    {
      key: 'playNext',
      label: 'Play next',
      icon: 'play-forward',
      run: () => {
        void playerService.playNext([track]);
        close();
      },
    },
    {
      key: 'addToQueue',
      label: 'Add to queue',
      icon: 'list',
      run: () => {
        void playerService.addToQueue([track]);
        close();
      },
    },
    {
      key: 'album',
      label: 'Go to album',
      icon: 'disc',
      available: Boolean(track.album),
      run: () => {
        close();
        router.push({
          pathname: '/album',
          params: {
            title: track.album ?? '',
            artist: track.albumArtist ?? track.artist ?? UNKNOWN_ARTIST,
          },
        });
      },
    },
    {
      key: 'artist',
      label: 'Go to artist',
      icon: 'person',
      available: Boolean(track.albumArtist ?? track.artist),
      run: () => {
        close();
        router.push({
          pathname: '/artist',
          params: { name: track.albumArtist ?? track.artist ?? UNKNOWN_ARTIST },
        });
      },
    },
  ];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.scrim} onPress={close} accessibilityLabel="Dismiss track options">
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.handle} />

          <View style={styles.header}>
            <Artwork size={52} uri={track.artworkUri} seed={track.id} />
            <View style={styles.headerText}>
              <Text numberOfLines={1} style={styles.title}>
                {track.title}
              </Text>
              <Text numberOfLines={1} style={styles.subtitle}>
                {track.artist ?? UNKNOWN_ARTIST}
                {track.album ? ` · ${track.album}` : ''}
              </Text>
              <Text style={styles.meta}>
                {formatDuration(track.duration)}
                {track.year ? ` · ${track.year}` : ''}
                {track.genre ? ` · ${track.genre}` : ''}
              </Text>
            </View>
          </View>

          <View style={styles.divider} />

          {actions
            .filter((action) => action.available !== false)
            .map((action) => (
              <Pressable
                key={action.key}
                onPress={action.run}
                style={({ pressed }) => [styles.action, pressed && styles.actionPressed]}
                accessibilityRole="button"
                accessibilityLabel={action.label}
              >
                <Ionicons name={action.icon} size={20} color={theme.colors.onSurfaceVariant} />
                <Text style={styles.actionLabel}>{action.label}</Text>
              </Pressable>
            ))}
        </Pressable>
      </Pressable>
    </Modal>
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
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingHorizontal: theme.spacing.sm,
      paddingBottom: theme.spacing.md,
    },
    headerText: {
      flex: 1,
      gap: 1,
    },
    title: {
      ...theme.typescale.titleMedium,
      color: theme.colors.onSurface,
    },
    subtitle: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
    },
    meta: {
      ...theme.typescale.labelSmall,
      color: theme.colors.onSurfaceFaint,
    },
    divider: {
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.outlineVariant,
      marginBottom: theme.spacing.xs,
    },
    action: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.md,
      paddingHorizontal: theme.spacing.md,
      borderRadius: theme.shape.full,
    },
    actionPressed: {
      backgroundColor: theme.colors.surfaceContainerHighest,
    },
    actionLabel: {
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
    },
  });

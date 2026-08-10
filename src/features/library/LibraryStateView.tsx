import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { openAppSettings, type MediaAccess } from '../../services/library/permissions';
import type { ScanProgress } from '../../services/library/scanner';
import { StateView } from '../../ui/components/StateView';
import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';
import { useLibrary } from './LibraryProvider';

/**
 * Renders whichever non-content state the library is in, or `null` when there's
 * content to show. Every library tab starts by rendering this, so permission,
 * scanning, and error handling live in one place.
 */
export function LibraryStateView({ emptyMessage }: { emptyMessage: string }) {
  const { status, access, tracks, progress, error, requestAccess, rescan } = useLibrary();

  if (status === 'checking' || status === 'scanning') {
    return <ScanningState progress={progress} />;
  }

  if (status === 'needs-permission') {
    return <PermissionState access={access} onRequest={() => void requestAccess()} />;
  }

  if (status === 'error') {
    return (
      <StateView
        icon="alert-circle-outline"
        title="Couldn't read your music"
        message={error ?? 'Something went wrong while scanning this device.'}
        actionLabel="Try again"
        onAction={() => void rescan()}
      />
    );
  }

  if (tracks.length === 0) {
    return (
      <StateView
        icon="musical-notes-outline"
        title="No music found"
        message={emptyMessage}
        actionLabel="Scan again"
        onAction={() => void rescan()}
      />
    );
  }

  return null;
}

/** Human-readable description of what the scanner is currently doing. */
function phaseLabel(progress: ScanProgress | null): string {
  if (!progress) return 'Preparing…';
  switch (progress.phase) {
    case 'enumerating':
      return 'Looking for music…';
    case 'reading-tags':
      return 'Reading song details…';
    case 'saving':
      return 'Saving your library…';
    default:
      return 'Scanning…';
  }
}

function ScanningState({ progress }: { progress: ScanProgress | null }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const ratio =
    progress && progress.total && progress.total > 0
      ? Math.min(progress.scanned / progress.total, 1)
      : 0;

  const countLabel =
    progress && progress.total !== null
      ? `${progress.scanned} of ${progress.total}`
      : progress
        ? `${progress.scanned}`
        : null;

  return (
    <View style={styles.centred}>
      <ActivityIndicator color={theme.colors.primary} />
      <Text style={styles.label}>{phaseLabel(progress)}</Text>

      {/* Determinate bar once we know the total; the spinner covers the rest. */}
      {ratio > 0 ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${ratio * 100}%` }]} />
        </View>
      ) : null}

      {countLabel ? <Text style={styles.count}>{countLabel}</Text> : null}
      {progress && progress.parsed > 0 ? (
        <Text style={styles.count}>{progress.parsed} new or updated</Text>
      ) : null}
    </View>
  );
}

function PermissionState({
  access,
  onRequest,
}: {
  access: MediaAccess;
  onRequest: () => void;
}) {
  // Expo Go's manifest doesn't declare READ_MEDIA_AUDIO, so no amount of asking
  // will help — say so plainly rather than looping the user through a dialog
  // that can't succeed.
  if (access === 'unsupported') {
    return (
      <StateView
        icon="construct-outline"
        title="Development build required"
        message="Expo Go can't grant access to audio files on Android — its own manifest doesn't declare the permission. Everything else works here, but finding your music needs a development build of this app."
      />
    );
  }

  // Once the OS stops letting us ask, the only way back is the Settings app.
  if (access === 'blocked') {
    return (
      <StateView
        icon="lock-closed-outline"
        title="Music access is blocked"
        message="Android won't let us ask again. Enable Music and audio for this app in system settings, then come back."
        actionLabel="Open settings"
        onAction={() => void openAppSettings()}
      />
    );
  }

  return (
    <StateView
      icon="folder-open-outline"
      title="Let us find your music"
      message="We need permission to read the audio files on this device. Nothing ever leaves your phone."
      actionLabel="Allow access"
      onAction={onRequest}
    />
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    centred: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xxl,
      gap: theme.spacing.sm,
    },
    label: {
      ...theme.typescale.titleMedium,
      color: theme.colors.onSurface,
      marginTop: theme.spacing.xs,
    },
    progressTrack: {
      alignSelf: 'stretch',
      height: 4,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.surfaceContainerHigh,
      overflow: 'hidden',
      marginTop: theme.spacing.xs,
    },
    progressFill: {
      height: '100%',
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
    },
    count: {
      ...theme.typescale.labelMedium,
      color: theme.colors.onSurfaceVariant,
      fontVariant: ['tabular-nums'],
    },
  });

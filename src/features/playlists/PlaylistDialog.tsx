import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { useTheme, useThemedStyles, type Theme } from '../../ui/theme';

/**
 * Create / rename dialog for a playlist.
 *
 * A plain `Modal` with a `TextInput` rather than `Alert.prompt`, which is
 * iOS-only — on Android there is no built-in text prompt at all.
 */
export function PlaylistDialog({
  visible,
  mode,
  initialName = '',
  initialDescription = '',
  onSubmit,
  onCancel,
}: {
  visible: boolean;
  mode: 'create' | 'rename';
  initialName?: string;
  initialDescription?: string;
  onSubmit: (name: string, description: string) => void;
  onCancel: () => void;
}) {
  // Nothing to render when closed, and unmounting is what resets the form —
  // hence no effect to copy props into state. Re-opening mounts a fresh `Form`
  // with the current initial values as its initial state.
  if (!visible) return null;

  return (
    <Form
      mode={mode}
      initialName={initialName}
      initialDescription={initialDescription}
      onSubmit={onSubmit}
      onCancel={onCancel}
    />
  );
}

function Form({
  mode,
  initialName,
  initialDescription,
  onSubmit,
  onCancel,
}: {
  mode: 'create' | 'rename';
  initialName: string;
  initialDescription: string;
  onSubmit: (name: string, description: string) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);

  const [name, setName] = useState(initialName);
  const [description, setDescription] = useState(initialDescription);

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.scrim} onPress={onCancel} accessibilityLabel="Dismiss">
        <Pressable style={styles.dialog} onPress={() => {}}>
          <Text style={styles.title}>{mode === 'create' ? 'New playlist' : 'Rename playlist'}</Text>

          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Playlist name"
            placeholderTextColor={theme.colors.onSurfaceFaint}
            style={styles.input}
            autoFocus
            maxLength={80}
            returnKeyType="next"
            accessibilityLabel="Playlist name"
          />

          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Description (optional)"
            placeholderTextColor={theme.colors.onSurfaceFaint}
            style={styles.input}
            maxLength={200}
            accessibilityLabel="Playlist description"
          />

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.textButtonLabel}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={() => canSubmit && onSubmit(trimmed, description.trim())}
              disabled={!canSubmit}
              style={({ pressed }) => [
                styles.primaryButton,
                !canSubmit && styles.disabled,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canSubmit }}
            >
              <Text style={styles.primaryButtonLabel}>
                {mode === 'create' ? 'Create' : 'Save'}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** Yes/no confirmation, used for destructive playlist actions. */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={styles.scrim} onPress={onCancel} accessibilityLabel="Dismiss">
        <Pressable style={styles.dialog} onPress={() => {}}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              style={({ pressed }) => [styles.textButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.textButtonLabel}>Cancel</Text>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              style={({ pressed }) => [styles.dangerButton, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.dangerButtonLabel}>{confirmLabel}</Text>
            </Pressable>
          </View>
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
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: theme.spacing.xl,
    },
    dialog: {
      alignSelf: 'stretch',
      backgroundColor: theme.colors.surfaceContainerHigh,
      borderRadius: theme.shape.extraLarge,
      padding: theme.spacing.xl,
      gap: theme.spacing.md,
    },
    title: {
      ...theme.typescale.headlineSmall,
      color: theme.colors.onSurface,
    },
    message: {
      ...theme.typescale.bodyMedium,
      color: theme.colors.onSurfaceVariant,
    },
    input: {
      ...theme.typescale.bodyLarge,
      color: theme.colors.onSurface,
      backgroundColor: theme.colors.surfaceContainerHighest,
      borderRadius: theme.shape.medium,
      paddingHorizontal: theme.spacing.md,
      paddingVertical: theme.spacing.md,
    },
    actions: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      alignItems: 'center',
      gap: theme.spacing.sm,
      marginTop: theme.spacing.xs,
    },
    textButton: {
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      borderRadius: theme.shape.full,
    },
    textButtonLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onSurfaceVariant,
    },
    primaryButton: {
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.primary,
    },
    primaryButtonLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onPrimary,
    },
    dangerButton: {
      paddingVertical: theme.spacing.sm,
      paddingHorizontal: theme.spacing.xl,
      borderRadius: theme.shape.full,
      backgroundColor: theme.colors.error,
    },
    dangerButtonLabel: {
      ...theme.typescale.labelLarge,
      color: theme.colors.onError,
    },
    pressed: {
      opacity: 0.7,
    },
    disabled: {
      opacity: 0.4,
    },
  });

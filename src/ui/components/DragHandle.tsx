import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet } from 'react-native';
import { useReorderableDrag } from 'react-native-reorderable-list';

import { useTheme, useThemedStyles, type Theme } from '../theme';

/**
 * Grip that starts a drag.
 *
 * Dragging is started from a dedicated handle rather than by long-pressing the
 * whole row, because the row's long-press already opens the track actions menu —
 * binding both to the same gesture would make one of them unreachable.
 *
 * **Dragging is not an accessible interaction**: a screen-reader user has no way
 * to perform it, and it's difficult with limited motor control. So rows that use
 * this must also expose `accessibilityActions` for moving up and down — see
 * `reorderAccessibility`.
 */
export function DragHandle({ label }: { label: string }) {
  const theme = useTheme();
  const styles = useThemedStyles(createStyles);
  const drag = useReorderableDrag();

  return (
    <Pressable
      // The library starts the drag from a long press on the handle.
      onLongPress={drag}
      delayLongPress={120}
      style={({ pressed }) => [styles.handle, pressed && styles.pressed]}
      // Hidden from assistive tech: it can't be operated that way, and the row's
      // accessibility actions provide the equivalent function.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      // Still labelled for anyone reading the tree directly.
      accessibilityLabel={`Drag to reorder ${label}`}
    >
      <Ionicons name="reorder-three" size={22} color={theme.colors.onSurfaceVariant} />
    </Pressable>
  );
}

/**
 * Accessibility actions that let a row be reordered without dragging.
 *
 * Spread onto the row's container. Assistive technologies surface these as
 * "Move up" / "Move down" actions, which is the only way a screen-reader user can
 * reorder a list at all.
 */
export function reorderAccessibility({
  index,
  count,
  onMove,
}: {
  index: number;
  count: number;
  onMove: (from: number, to: number) => void;
}) {
  const actions: { name: string; label: string }[] = [];
  if (index > 0) actions.push({ name: 'moveUp', label: 'Move up' });
  if (index < count - 1) actions.push({ name: 'moveDown', label: 'Move down' });

  return {
    accessibilityActions: actions,
    onAccessibilityAction: (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === 'moveUp') onMove(index, index - 1);
      if (event.nativeEvent.actionName === 'moveDown') onMove(index, index + 1);
    },
  };
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    handle: {
      // Wide enough to hit reliably while dragging.
      width: 44,
      height: 44,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.6,
    },
  });

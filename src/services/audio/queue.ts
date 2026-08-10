/**
 * Pure queue arithmetic, kept out of `PlayerService` so it can be reasoned about
 * and tested without an audio player or a device.
 *
 * The model separates two things that are easy to conflate:
 *
 * - `queue`  — the tracks in their natural order (the order the user sees them
 *              listed in).
 * - `order`  — indices into `queue`, in the order they'll actually play.
 *
 * With shuffle off, `order` is `[0, 1, 2, …]`. With shuffle on it's a permutation.
 * Playback position is an index into `order`, never into `queue`, which is what
 * makes toggling shuffle mid-song a matter of rebuilding one array.
 */

export type RepeatMode = 'off' | 'all' | 'one';

/** Cycles off → all → one → off. */
export function nextRepeatMode(mode: RepeatMode): RepeatMode {
  if (mode === 'off') return 'all';
  if (mode === 'all') return 'one';
  return 'off';
}

/**
 * Builds a play order over `length` tracks.
 *
 * When shuffling, `firstIndex` is moved to the front so that tapping a specific
 * song plays *that* song rather than a random one — the shuffle applies to
 * what comes after it.
 */
export function buildOrder(length: number, firstIndex: number, shuffle: boolean): number[] {
  const indices = Array.from({ length }, (_, index) => index);
  if (!shuffle || length <= 1) return indices;

  // Fisher-Yates: every permutation equally likely, in one pass.
  for (let i = indices.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const swap = indices[i]!;
    indices[i] = indices[j]!;
    indices[j] = swap;
  }

  const at = indices.indexOf(firstIndex);
  if (at > 0) {
    const swap = indices[0]!;
    indices[0] = indices[at]!;
    indices[at] = swap;
  }
  return indices;
}

/**
 * Builds the play order for a brand-new queue *and* the position to start at.
 *
 * Returning both together is deliberate. The two are easy to get inconsistent:
 * with shuffle off, `order` is the identity permutation, so the starting position
 * equals the tapped track's own index — but with shuffle on the tapped track is
 * moved to the front, so the position is 0. Deriving the position by *finding*
 * the track in `order` is correct either way.
 *
 * Getting this wrong is exactly the bug where tapping the tenth song plays the
 * first one, so it lives here, under test, rather than in the player.
 */
export function buildInitialOrder(
  length: number,
  startIndex: number,
  shuffle: boolean,
): { order: number[]; orderIndex: number } {
  if (length <= 0) return { order: [], orderIndex: -1 };

  const first = Math.min(Math.max(startIndex, 0), length - 1);
  const order = buildOrder(length, first, shuffle);
  const orderIndex = order.indexOf(first);

  return { order, orderIndex: orderIndex < 0 ? 0 : orderIndex };
}

/**
 * Recomputes `order` when shuffle is toggled, keeping the currently playing track
 * as the current entry so the music doesn't jump.
 *
 * Returns the new order and the position within it.
 */
export function reorderPreservingCurrent(
  length: number,
  currentQueueIndex: number,
  shuffle: boolean,
): { order: number[]; orderIndex: number } {
  if (!shuffle) {
    // Natural order: the current track sits at its own index.
    return {
      order: Array.from({ length }, (_, index) => index),
      orderIndex: Math.max(0, Math.min(currentQueueIndex, length - 1)),
    };
  }

  // Shuffled: the current track leads, everything else is randomised behind it.
  return { order: buildOrder(length, currentQueueIndex, true), orderIndex: 0 };
}

/**
 * Where playback goes after the current entry finishes or "next" is pressed.
 *
 * `manual` distinguishes a user pressing next from a track ending. Repeat-one
 * replays automatically, but a deliberate skip should still move on — trapping
 * the user on one track would be a bug, not a feature.
 *
 * Returns the next index into `order`, or null when playback should stop.
 */
export function nextOrderIndex(
  orderIndex: number,
  orderLength: number,
  repeat: RepeatMode,
  manual: boolean,
): number | null {
  if (orderLength === 0) return null;
  if (repeat === 'one' && !manual) return orderIndex;

  const candidate = orderIndex + 1;
  if (candidate < orderLength) return candidate;

  // Past the end.
  if (repeat === 'all') return 0;
  return null;
}

/**
 * Where "previous" goes. Wraps to the end under repeat-all; otherwise clamps at
 * the start. Returns null when there's nowhere to go, and the caller restarts the
 * current track instead.
 */
export function previousOrderIndex(
  orderIndex: number,
  orderLength: number,
  repeat: RepeatMode,
): number | null {
  if (orderLength === 0) return null;
  if (orderIndex > 0) return orderIndex - 1;
  if (repeat === 'all') return orderLength - 1;
  return null;
}

/**
 * Inserts `count` new tracks appended to `queue` into `order` directly after the
 * current entry — the "play next" behaviour.
 *
 * `queue` has already grown, so the new natural indices are the last `count`.
 */
export function insertAfterCurrent(
  order: number[],
  orderIndex: number,
  queueLengthBefore: number,
  count: number,
): number[] {
  const added = Array.from({ length: count }, (_, offset) => queueLengthBefore + offset);
  const insertAt = orderIndex < 0 ? 0 : orderIndex + 1;
  return [...order.slice(0, insertAt), ...added, ...order.slice(insertAt)];
}

/**
 * Removes one entry from `order`, returning the new order and the adjusted
 * position.
 *
 * Removing an entry *before* the current one shifts the current position down by
 * one; removing the current entry itself keeps the index, which now points at
 * what came after it. `queue` is intentionally left untouched — an orphaned track
 * costs a little memory and avoids reindexing every entry in `order`.
 */
export function removeFromOrder(
  order: number[],
  orderIndex: number,
  removeAt: number,
): { order: number[]; orderIndex: number } {
  if (removeAt < 0 || removeAt >= order.length) return { order, orderIndex };

  const next = [...order.slice(0, removeAt), ...order.slice(removeAt + 1)];
  let nextIndex = orderIndex;
  if (removeAt < orderIndex) nextIndex = orderIndex - 1;
  // Clamp when the last entry was removed.
  if (nextIndex > next.length - 1) nextIndex = next.length - 1;

  return { order: next, orderIndex: nextIndex };
}

/**
 * Moves an entry within `order`, keeping the currently playing entry current.
 *
 * The position is recomputed by following the moved element rather than by
 * arithmetic on the indices, which is easy to get subtly wrong.
 */
export function moveInOrder(
  order: number[],
  orderIndex: number,
  from: number,
  to: number,
): { order: number[]; orderIndex: number } {
  if (
    from < 0 ||
    from >= order.length ||
    to < 0 ||
    to >= order.length ||
    from === to
  ) {
    return { order, orderIndex };
  }

  // Remember which queue index is playing, then find it again afterwards.
  const currentQueueIndex = order[orderIndex];

  const next = [...order];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);

  const nextIndex = currentQueueIndex === undefined ? orderIndex : next.indexOf(currentQueueIndex);
  return { order: next, orderIndex: nextIndex === -1 ? orderIndex : nextIndex };
}

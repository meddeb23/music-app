// Exercises the pure queue arithmetic in src/services/audio/queue.ts.
// Run against the tsc-compiled CJS output.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);

const OUT = resolve(process.cwd(), process.argv[2] ?? '.tmp/queue');
const q = require(`${OUT}/queue.js`);

let failures = 0;
let checks = 0;

function check(label, actual, expected) {
  checks += 1;
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) {
    failures += 1;
    console.log(`  FAIL ${label}: got ${a}, want ${e}`);
  }
}

function checkTrue(label, condition) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.log(`  FAIL ${label}`);
  }
}

console.log('repeat mode cycling');
check('off -> all', q.nextRepeatMode('off'), 'all');
check('all -> one', q.nextRepeatMode('all'), 'one');
check('one -> off', q.nextRepeatMode('one'), 'off');

console.log('buildOrder');
check('identity without shuffle', q.buildOrder(4, 0, false), [0, 1, 2, 3]);
check('identity ignores firstIndex', q.buildOrder(4, 2, false), [0, 1, 2, 3]);
check('single track', q.buildOrder(1, 0, true), [0]);
check('empty', q.buildOrder(0, 0, true), []);
// Shuffle is random, so assert the invariants rather than an exact array.
for (let trial = 0; trial < 200; trial += 1) {
  const order = q.buildOrder(8, 5, true);
  if (order.length !== 8) { failures += 1; console.log('  FAIL shuffled length'); break; }
  if (order[0] !== 5) { failures += 1; console.log(`  FAIL shuffled must start at firstIndex, got ${order[0]}`); break; }
  if (new Set(order).size !== 8) { failures += 1; console.log('  FAIL shuffled must be a permutation'); break; }
  if (Math.min(...order) !== 0 || Math.max(...order) !== 7) { failures += 1; console.log('  FAIL shuffled range'); break; }
}
checks += 4;
// A shuffle that never actually reorders would pass the above; confirm it varies.
const seen = new Set();
for (let trial = 0; trial < 200; trial += 1) seen.add(q.buildOrder(8, 0, true).join(','));
checkTrue('shuffle produces varied orders', seen.size > 10);

console.log('buildInitialOrder');
{
  // The regression this guards: tapping the tenth song must start the tenth song.
  // Previously the order was built correctly but the starting position was
  // hard-coded to 0, so with shuffle off every tap played track 1.
  for (const startIndex of [0, 1, 5, 9]) {
    const result = q.buildInitialOrder(10, startIndex, false);
    check(`unshuffled start ${startIndex} keeps position`, result.orderIndex, startIndex);
    check(
      `unshuffled start ${startIndex} resolves to the tapped track`,
      result.order[result.orderIndex],
      startIndex,
    );
  }

  for (const startIndex of [0, 3, 7]) {
    const result = q.buildInitialOrder(10, startIndex, true);
    check(`shuffled start ${startIndex} begins at 0`, result.orderIndex, 0);
    check(
      `shuffled start ${startIndex} resolves to the tapped track`,
      result.order[result.orderIndex],
      startIndex,
    );
    checkTrue(
      `shuffled start ${startIndex} keeps every track`,
      new Set(result.order).size === 10,
    );
  }

  check('clamps a start index past the end', q.buildInitialOrder(3, 99, false), {
    order: [0, 1, 2],
    orderIndex: 2,
  });
  check('clamps a negative start index', q.buildInitialOrder(3, -5, false), {
    order: [0, 1, 2],
    orderIndex: 0,
  });
  check('empty queue', q.buildInitialOrder(0, 0, false), { order: [], orderIndex: -1 });
  check('single track', q.buildInitialOrder(1, 0, true), { order: [0], orderIndex: 0 });
}

console.log('reorderPreservingCurrent');
check('shuffle off restores natural position', q.reorderPreservingCurrent(5, 3, false), {
  order: [0, 1, 2, 3, 4],
  orderIndex: 3,
});
check('shuffle off clamps out-of-range', q.reorderPreservingCurrent(3, 99, false), {
  order: [0, 1, 2],
  orderIndex: 2,
});
{
  const result = q.reorderPreservingCurrent(6, 4, true);
  check('shuffle on puts current first', result.order[0], 4);
  check('shuffle on sets index 0', result.orderIndex, 0);
  checkTrue('shuffle on keeps every track', new Set(result.order).size === 6);
}

console.log('nextOrderIndex');
check('advances', q.nextOrderIndex(0, 3, 'off', false), 1);
check('stops at end with repeat off', q.nextOrderIndex(2, 3, 'off', false), null);
check('wraps with repeat all', q.nextOrderIndex(2, 3, 'all', false), 0);
check('repeat one replays on auto-advance', q.nextOrderIndex(1, 3, 'one', false), 1);
check('repeat one still skips on manual next', q.nextOrderIndex(1, 3, 'one', true), 2);
check('repeat one manual at end stops', q.nextOrderIndex(2, 3, 'one', true), null);
check('repeat one manual at end wraps under all', q.nextOrderIndex(2, 3, 'all', true), 0);
check('empty order', q.nextOrderIndex(0, 0, 'all', false), null);

console.log('previousOrderIndex');
check('steps back', q.previousOrderIndex(2, 4, 'off'), 1);
check('start with repeat off', q.previousOrderIndex(0, 4, 'off'), null);
check('start wraps under repeat all', q.previousOrderIndex(0, 4, 'all'), 3);
check('empty order', q.previousOrderIndex(0, 0, 'all'), null);

console.log('insertAfterCurrent');
check('inserts after current', q.insertAfterCurrent([0, 1, 2], 0, 3, 2), [0, 3, 4, 1, 2]);
check('inserts at end when current is last', q.insertAfterCurrent([0, 1], 1, 2, 1), [0, 1, 2]);
check('inserts at front when nothing playing', q.insertAfterCurrent([0, 1], -1, 2, 1), [2, 0, 1]);

console.log('removeFromOrder');
check('removes after current', q.removeFromOrder([0, 1, 2, 3], 1, 3), { order: [0, 1, 2], orderIndex: 1 });
check('removing before current shifts index', q.removeFromOrder([0, 1, 2, 3], 2, 0), { order: [1, 2, 3], orderIndex: 1 });
check('removing current keeps index', q.removeFromOrder([0, 1, 2, 3], 1, 1), { order: [0, 2, 3], orderIndex: 1 });
check('removing last clamps index', q.removeFromOrder([0, 1], 1, 1), { order: [0], orderIndex: 0 });
check('out of range is a no-op', q.removeFromOrder([0, 1], 0, 9), { order: [0, 1], orderIndex: 0 });
check('negative is a no-op', q.removeFromOrder([0, 1], 0, -1), { order: [0, 1], orderIndex: 0 });

console.log('moveInOrder');
check('moves later, current follows', q.moveInOrder([0, 1, 2, 3], 0, 0, 2), { order: [1, 2, 0, 3], orderIndex: 2 });
check('moves earlier, current follows', q.moveInOrder([0, 1, 2, 3], 3, 3, 0), { order: [3, 0, 1, 2], orderIndex: 0 });
check('moving another entry past current shifts index', q.moveInOrder([0, 1, 2, 3], 2, 0, 3), { order: [1, 2, 3, 0], orderIndex: 1 });
check('same position is a no-op', q.moveInOrder([0, 1, 2], 1, 1, 1), { order: [0, 1, 2], orderIndex: 1 });
check('out of range is a no-op', q.moveInOrder([0, 1, 2], 1, 0, 9), { order: [0, 1, 2], orderIndex: 1 });

// A full shuffle-toggle round trip must land back where it started.
console.log('shuffle round trip');
{
  const length = 10;
  const naturalIndex = 6;
  const on = q.reorderPreservingCurrent(length, naturalIndex, true);
  const currentQueueIndex = on.order[on.orderIndex];
  check('current track unchanged by enabling shuffle', currentQueueIndex, naturalIndex);
  const off = q.reorderPreservingCurrent(length, currentQueueIndex, false);
  check('current track unchanged by disabling shuffle', off.order[off.orderIndex], naturalIndex);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.log(`${failures} FAILED`);
  process.exit(1);
}

// Exercises the path helpers and the folder-tree builder.
// Run against the tsc-compiled CJS output.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);

const OUT = resolve(process.cwd(), process.argv[2] ?? '.tmp/folders');
const p = require(`${OUT}/utils/path.js`);
const t = require(`${OUT}/features/folders/folderTree.js`);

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

const ROOT = '/storage/emulated/0';

console.log('pathFromUri');
check('plain path', p.pathFromUri(`file://${ROOT}/Music/a.mp3`), `${ROOT}/Music/a.mp3`);
check('percent-decodes spaces', p.pathFromUri(`file://${ROOT}/Live%20Sets/a.mp3`), `${ROOT}/Live Sets/a.mp3`);
check('percent-decodes non-ascii', p.pathFromUri('file:///m/Bj%C3%B6rk/a.mp3'), '/m/Björk/a.mp3');
check('rejects content uri', p.pathFromUri('content://media/external/audio/media/42'), null);
check('rejects empty', p.pathFromUri('file://'), null);
check('tolerates bad escapes', p.pathFromUri('file:///m/100%/a.mp3'), '/m/100%/a.mp3');

console.log('folderFromUri');
check('nested', p.folderFromUri(`file://${ROOT}/Music/Live/a.mp3`), `${ROOT}/Music/Live`);
check('one level', p.folderFromUri('file:///Music/a.mp3'), '/Music');
check('at filesystem root', p.folderFromUri('file:///a.mp3'), '/');
check('non-file uri', p.folderFromUri('content://x/1'), null);
check('decodes folder name', p.folderFromUri(`file://${ROOT}/My%20Mix/a.mp3`), `${ROOT}/My Mix`);

console.log('folderName');
check('leaf', p.folderName(`${ROOT}/Music/Live`), 'Live');
check('trailing slash', p.folderName('/a/b/'), 'b');
check('root', p.folderName('/'), '/');
check('single segment', p.folderName('/Music'), 'Music');

console.log('parentFolder');
check('nested', p.parentFolder(`${ROOT}/Music/Live`), `${ROOT}/Music`);
check('one level', p.parentFolder('/Music'), '/');
check('root has none', p.parentFolder('/'), null);
check('trailing slash', p.parentFolder('/a/b/'), '/a');

console.log('pathSegments / ancestorPaths');
check('segments', p.pathSegments('/a/b/c'), ['a', 'b', 'c']);
check('segments of root', p.pathSegments('/'), []);
check('ancestors', p.ancestorPaths('/a/b/c'), ['/a', '/a/b', '/a/b/c']);
check('ancestors of single', p.ancestorPaths('/a'), ['/a']);

console.log('displayPath');
check('strips emulated prefix', p.displayPath(`${ROOT}/Music/Live`), 'Music/Live');
check('emulated root itself', p.displayPath(ROOT), 'Internal storage');
check('strips sdcard prefix', p.displayPath('/sdcard/Music'), 'Music');
check('keeps removable volume id', p.displayPath('/storage/1A2B-3C4D/Music'), '1A2B-3C4D/Music');
check('removable root', p.displayPath('/storage/1A2B-3C4D'), '1A2B-3C4D');
check('passes through unknown', p.displayPath('/data/x'), '/data/x');

console.log('buildFolderTree');
{
  const tree = t.buildFolderTree([
    { path: `${ROOT}/Music/Rock`, trackCount: 3, totalDuration: 600 },
    { path: `${ROOT}/Music/Jazz`, trackCount: 2, totalDuration: 400 },
    { path: `${ROOT}/Music/Jazz/Live`, trackCount: 5, totalDuration: 1000 },
  ]);

  // Intermediate directories must exist even though no file sits in them.
  check('synthesises intermediate dirs', tree.nodes.has(`${ROOT}/Music`), true);
  check('synthesises filesystem ancestors', tree.nodes.has('/storage'), true);

  const music = tree.nodes.get(`${ROOT}/Music`);
  check('no direct tracks in Music', music.directTrackCount, 0);
  check('Music totals include descendants', music.totalTrackCount, 10);
  check('Music duration aggregates', music.totalDuration, 2000);
  check('Music children sorted by name', music.children.map(p.folderName), ['Jazz', 'Rock']);

  const jazz = tree.nodes.get(`${ROOT}/Music/Jazz`);
  check('Jazz direct count', jazz.directTrackCount, 2);
  check('Jazz total includes Live', jazz.totalTrackCount, 7);

  // The root walk must skip /storage, /emulated, /0 and land on the branch point.
  check('root skips single-child chain', tree.roots, [`${ROOT}/Music`]);

  const crumbs = t.breadcrumbs(tree, `${ROOT}/Music/Jazz/Live`).map((node) => node.name);
  check('breadcrumbs start at root', crumbs, ['Music', 'Jazz', 'Live']);

  const children = t.childNodes(tree, `${ROOT}/Music`).map((node) => node.name);
  check('childNodes resolves and sorts', children, ['Jazz', 'Rock']);
}

console.log('buildFolderTree — root stops at tracks, not just branches');
{
  // Music sits directly in /0, so browsing must start there rather than descending.
  const tree = t.buildFolderTree([
    { path: ROOT, trackCount: 1, totalDuration: 100 },
    { path: `${ROOT}/Music`, trackCount: 1, totalDuration: 100 },
  ]);
  check('stops at folder holding tracks', tree.roots, [ROOT]);
}

console.log('buildFolderTree — multiple volumes');
{
  const tree = t.buildFolderTree([
    { path: `${ROOT}/Music/A`, trackCount: 1, totalDuration: 10 },
    { path: '/storage/1A2B-3C4D/Tunes/B', trackCount: 2, totalDuration: 20 },
  ]);
  // Both volumes hang off /storage, so that's the branch point and the only root.
  check('single shared root at branch point', tree.roots, ['/storage']);
  const storage = tree.nodes.get('/storage');
  check('storage aggregates both volumes', storage.totalTrackCount, 3);
  check('storage has two children', storage.children.length, 2);
}

console.log('buildFolderTree — edge cases');
{
  const empty = t.buildFolderTree([]);
  check('empty input has no nodes', empty.nodes.size, 0);
  check('empty input has no roots', empty.roots, []);

  // The same folder appearing twice should sum, not overwrite.
  const dup = t.buildFolderTree([
    { path: '/m/A', trackCount: 2, totalDuration: 20 },
    { path: '/m/A', trackCount: 3, totalDuration: 30 },
  ]);
  check('duplicate folder stats sum', dup.nodes.get('/m/A').directTrackCount, 5);
  check('duplicate durations sum', dup.nodes.get('/m/A').totalDuration, 50);
  check('no duplicate child links', dup.nodes.get('/m').children, ['/m/A']);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.log(`${failures} FAILED`);
  process.exit(1);
}

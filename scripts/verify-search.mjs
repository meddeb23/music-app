// Exercises the search matching primitives.
// Run against the tsc-compiled CJS output.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);

const OUT = resolve(process.cwd(), process.argv[2] ?? '.tmp/search');
const s = require(`${OUT}/search.js`);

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

console.log('normalizeForSearch');
check('lowercases', s.normalizeForSearch('Daft Punk'), 'daft punk');
check('folds accents', s.normalizeForSearch('Beyoncé'), 'beyonce');
check('folds Björk', s.normalizeForSearch('Björk'), 'bjork');
check('folds ligatures', s.normalizeForSearch('Æther Œuvre'), 'aether oeuvre');
check('folds eszett', s.normalizeForSearch('Straße'), 'strasse');
check('punctuation becomes space', s.normalizeForSearch('AC/DC'), 'ac dc');
check('collapses whitespace', s.normalizeForSearch('  a   b  '), 'a b');
check('strips symbols', s.normalizeForSearch('Sigur Rós – ( )'), 'sigur ros');
check('keeps digits', s.normalizeForSearch('Blink-182'), 'blink 182');
check('empty stays empty', s.normalizeForSearch('!!!'), '');
check('cyrillic passes through', s.normalizeForSearch('Энигма'), 'энигма');

console.log('queryTerms');
check('splits words', s.queryTerms('Daft Punk'), ['daft', 'punk']);
check('single word', s.queryTerms('discovery'), ['discovery']);
check('empty query', s.queryTerms(''), []);
check('punctuation-only query', s.queryTerms('...'), []);
check('normalises while splitting', s.queryTerms('AC/DC Back'), ['ac', 'dc', 'back']);

console.log('matchesTerms');
const haystack = s.normalizeForSearch('Discovery Daft Punk Electronic');
check('single term present', s.matchesTerms(haystack, ['daft']), true);
check('all terms present, any order', s.matchesTerms(haystack, ['punk', 'discovery']), true);
check('one term missing fails', s.matchesTerms(haystack, ['daft', 'nirvana']), false);
check('no terms never matches', s.matchesTerms(haystack, []), false);
check('substring within a word matches', s.matchesTerms(haystack, ['cover']), true);
// The AND behaviour is the point: words from different fields still match together.
check('terms from different fields', s.matchesTerms(haystack, ['discovery', 'electronic']), true);

console.log('matchRank');
{
  const field = s.normalizeForSearch('Discovery');
  const withPrefix = s.normalizeForSearch('Daft Punk Discovery');
  const midWord = s.normalizeForSearch('Rediscovery');

  check('field prefix ranks best', s.matchRank(field, ['disc']), 0);
  check('word-boundary ranks second', s.matchRank(withPrefix, ['disc']), 1);
  check('mid-word ranks last', s.matchRank(midWord, ['disc']), 2);
  check('no match is Infinity', s.matchRank(field, ['nirvana']), Infinity);
  check('no terms is Infinity', s.matchRank(field, []), Infinity);

  // Ordering by rank must put the exact-ish match first.
  const ranked = [midWord, withPrefix, field]
    .map((value) => ({ value, score: s.matchRank(value, ['disc']) }))
    .sort((a, b) => a.score - b.score)
    .map((entry) => entry.value);
  check('sorts best-first', ranked, [field, withPrefix, midWord]);
}

console.log('escapeLike');
check('escapes underscore', s.escapeLike('My_Music'), 'My\\_Music');
check('escapes percent', s.escapeLike('100% Pure'), '100\\% Pure');
check('escapes backslash', s.escapeLike('a\\b'), 'a\\\\b');
check('leaves ordinary text alone', s.escapeLike('Daft Punk'), 'Daft Punk');

console.log('accent-insensitive search end to end');
{
  // The exit criterion from the plan: "beyonce" finds "Beyoncé".
  const stored = s.buildSearchText(['Crazy In Love', 'Beyoncé', 'Dangerously In Love', null]);
  check('query without accents matches stored accented text',
    s.matchesTerms(stored, s.queryTerms('beyonce')), true);
  check('query with accents also matches',
    s.matchesTerms(stored, s.queryTerms('Beyoncé')), true);
  check('multi-field query matches',
    s.matchesTerms(stored, s.queryTerms('beyonce crazy')), true);
  check('nulls are skipped, not stringified',
    stored.includes('null'), false);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.log(`${failures} FAILED`);
  process.exit(1);
}

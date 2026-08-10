// Exercises the tag parsers against synthetic files built byte-by-byte from the
// container specs. Run against the tsc-compiled CJS output.
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const require = createRequire(import.meta.url);

// Resolve against cwd, not this file's directory, so `npm run` passes a
// project-relative path like `.tmp/meta`.
const OUT = resolve(process.cwd(), process.argv[2] ?? '.tmp/meta');
const { parseId3v2, parseId3v1 } = require(`${OUT}/id3.js`);
const { parseFlac, parseOgg } = require(`${OUT}/vorbis.js`);
const { parseMp4 } = require(`${OUT}/mp4.js`);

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

/** Minimal ByteSource over an in-memory buffer. */
function sourceOf(bytes) {
  return {
    size: bytes.length,
    async read(offset, length) {
      if (offset < 0 || offset >= bytes.length || length <= 0) return new Uint8Array(0);
      return new Uint8Array(bytes.subarray(offset, Math.min(offset + length, bytes.length)));
    },
    close() {},
  };
}

const ascii = (s) => Uint8Array.from([...s].map((c) => c.charCodeAt(0) & 0xff));
const cat = (...parts) => {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32be = (n) => Uint8Array.from([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const u32le = (n) => Uint8Array.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const u24be = (n) => Uint8Array.from([(n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const syncsafe = (n) => Uint8Array.from([(n >>> 21) & 0x7f, (n >>> 14) & 0x7f, (n >>> 7) & 0x7f, n & 0x7f]);

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]);
const PNG = cat(Uint8Array.from([0x89]), ascii('PNG'), Uint8Array.from([13, 10, 26, 10, 1, 2, 3, 4]));

// ---------------------------------------------------------------- ID3v2

function id3Frame(id, body, { v4 } = {}) {
  return cat(ascii(id), v4 ? syncsafe(body.length) : u32be(body.length), Uint8Array.from([0, 0]), body);
}
const textBody = (enc, text) => cat(Uint8Array.from([enc]), enc === 3 ? Buffer.from(text, 'utf8') : ascii(text));

function id3v2(frames, { major = 3, flags = 0 } = {}) {
  const body = cat(...frames);
  return cat(ascii('ID3'), Uint8Array.from([major, 0, flags]), syncsafe(body.length), body);
}

function apicBody(mime, image, { enc = 0 } = {}) {
  return cat(Uint8Array.from([enc]), ascii(mime), Uint8Array.from([0]), Uint8Array.from([3]), Uint8Array.from([0]), image);
}

async function testId3v23() {
  console.log('ID3v2.3');
  const tag = id3v2([
    id3Frame('TIT2', textBody(0, 'Xtal')),
    id3Frame('TPE1', textBody(0, 'Aphex Twin')),
    id3Frame('TALB', textBody(0, 'Selected Ambient Works')),
    id3Frame('TPE2', textBody(0, 'Various Artists')),
    id3Frame('TRCK', textBody(0, '3/13')),
    id3Frame('TPOS', textBody(0, '1/2')),
    id3Frame('TYER', textBody(0, '1992')),
    id3Frame('TCON', textBody(0, '(26)')),
    id3Frame('APIC', apicBody('image/jpeg', JPEG)),
  ]);
  const m = await parseId3v2(sourceOf(cat(tag, ascii('AUDIODATA'))));
  check('title', m.title, 'Xtal');
  check('artist', m.artist, 'Aphex Twin');
  check('album', m.album, 'Selected Ambient Works');
  check('albumArtist', m.albumArtist, 'Various Artists');
  check('trackNumber', m.trackNumber, 3);
  check('discNumber', m.discNumber, 1);
  check('year', m.year, 1992);
  check('genre (index 26 -> Ambient)', m.genre, 'Ambient');
  check('artwork mime', m.artwork?.mimeType, 'image/jpeg');
  check('artwork bytes', Array.from(m.artwork?.bytes ?? []), Array.from(JPEG));
}

async function testId3v24Utf8Synchsafe() {
  console.log('ID3v2.4 (synchsafe frame sizes, UTF-8, TDRC)');
  const tag = id3v2([
    id3Frame('TIT2', textBody(3, 'Café del Mar'), { v4: true }),
    id3Frame('TPE1', textBody(3, 'Энигма'), { v4: true }),
    id3Frame('TDRC', textBody(3, '2001-05-17'), { v4: true }),
  ], { major: 4 });
  const m = await parseId3v2(sourceOf(tag));
  check('utf8 title', m.title, 'Café del Mar');
  check('cyrillic artist', m.artist, 'Энигма');
  check('year from TDRC', m.year, 2001);
}

async function testId3v24Utf16() {
  console.log('ID3v2.4 (UTF-16 with BOM)');
  const utf16 = cat(Uint8Array.from([0xff, 0xfe]), new Uint8Array(Buffer.from('Björk', 'utf16le')));
  const tag = id3v2([id3Frame('TIT2', cat(Uint8Array.from([1]), utf16), { v4: true })], { major: 4 });
  const m = await parseId3v2(sourceOf(tag));
  check('utf16 title', m.title, 'Björk');
}

async function testId3v22() {
  console.log('ID3v2.2 (3-char frame IDs)');
  const frame = (id, body) => cat(ascii(id), u24be(body.length), body);
  const picBody = cat(Uint8Array.from([0]), ascii('PNG'), Uint8Array.from([3]), Uint8Array.from([0]), PNG);
  const tag = id3v2([frame('TT2', textBody(0, 'Old Tag')), frame('TP1', textBody(0, 'Someone')), frame('PIC', picBody)], { major: 2 });
  const m = await parseId3v2(sourceOf(tag));
  check('v2.2 title', m.title, 'Old Tag');
  check('v2.2 artist', m.artist, 'Someone');
  check('v2.2 pic mime', m.artwork?.mimeType, 'image/png');
}

async function testUnsynchronisation() {
  console.log('ID3v2.3 unsynchronisation');
  // "A" 0xFF 0x00 "B" decodes to "A" 0xFF "B"
  const raw = cat(Uint8Array.from([0]), ascii('A'), Uint8Array.from([0xff, 0x00]), ascii('B'));
  const tag = id3v2([id3Frame('TIT2', raw)], { flags: 0x80 });
  const m = await parseId3v2(sourceOf(tag));
  check('unsync title length', m.title?.length, 3);
  check('unsync middle byte', m.title?.charCodeAt(1), 0xff);
}

async function testNoTag() {
  console.log('Non-ID3 input');
  check('rejects non-ID3', await parseId3v2(sourceOf(ascii('NOTATAGATALL'))), null);
}

// ---------------------------------------------------------------- ID3v1

async function testId3v1() {
  console.log('ID3v1.1');
  const pad = (s, n) => { const b = new Uint8Array(n); b.set(ascii(s).subarray(0, n)); return b; };
  const comment = new Uint8Array(30);
  comment.set(ascii('note'));
  comment[28] = 0;
  comment[29] = 7; // track number
  const tag = cat(ascii('TAG'), pad('Title Here', 30), pad('Artist Here', 30), pad('Album Here', 30), pad('1987', 4), comment, Uint8Array.from([17]));
  check('tag is 128 bytes', tag.length, 128);
  const m = await parseId3v1(sourceOf(cat(ascii('MP3AUDIO'), tag)));
  check('v1 title', m.title, 'Title Here');
  check('v1 artist', m.artist, 'Artist Here');
  check('v1 album', m.album, 'Album Here');
  check('v1 year', m.year, 1987);
  check('v1 track', m.trackNumber, 7);
  check('v1 genre (17 -> Rock)', m.genre, 'Rock');
}

// ----------------------------------------------------------------- FLAC

function flacBlock(type, body, isLast) {
  return cat(Uint8Array.from([(isLast ? 0x80 : 0) | type]), u24be(body.length), body);
}
function vorbisCommentBody(comments) {
  const vendor = ascii('reference libFLAC');
  const encoded = comments.map((c) => { const b = new Uint8Array(Buffer.from(c, 'utf8')); return cat(u32le(b.length), b); });
  return cat(u32le(vendor.length), vendor, u32le(comments.length), ...encoded);
}

async function testFlac() {
  console.log('FLAC (Vorbis comments + PICTURE)');
  const mime = ascii('image/jpeg');
  const desc = ascii('cover');
  const picture = cat(u32be(3), u32be(mime.length), mime, u32be(desc.length), desc,
    u32be(500), u32be(500), u32be(24), u32be(0), u32be(JPEG.length), JPEG);
  const file = cat(ascii('fLaC'),
    flacBlock(0, new Uint8Array(34), false), // STREAMINFO
    flacBlock(4, vorbisCommentBody([
      'TITLE=Weightless', 'ARTIST=Marconi Union', 'ALBUM=Ambient Transmissions',
      'ALBUMARTIST=Marconi Union', 'TRACKNUMBER=2/8', 'DISCNUMBER=1', 'DATE=2012-11-01', 'GENRE=Ambient',
    ]), false),
    flacBlock(6, picture, true));
  const m = await parseFlac(sourceOf(file));
  check('flac title', m.title, 'Weightless');
  check('flac artist', m.artist, 'Marconi Union');
  check('flac album', m.album, 'Ambient Transmissions');
  check('flac albumArtist', m.albumArtist, 'Marconi Union');
  check('flac track', m.trackNumber, 2);
  check('flac disc', m.discNumber, 1);
  check('flac year', m.year, 2012);
  check('flac genre', m.genre, 'Ambient');
  check('flac art mime', m.artwork?.mimeType, 'image/jpeg');
  check('flac art bytes', Array.from(m.artwork?.bytes ?? []), Array.from(JPEG));
  check('rejects non-flac', await parseFlac(sourceOf(ascii('OggS____'))), null);
}

// ------------------------------------------------------------------ Ogg

async function testOgg() {
  console.log('Ogg Vorbis + Opus');
  const vorbis = cat(ascii('OggS'), new Uint8Array(20), Uint8Array.from([0x03]), ascii('vorbis'),
    vorbisCommentBody(['TITLE=Ogg Song', 'ARTIST=Ogg Artist', 'DATE=1999']));
  const mv = await parseOgg(sourceOf(vorbis));
  check('ogg title', mv.title, 'Ogg Song');
  check('ogg artist', mv.artist, 'Ogg Artist');
  check('ogg year', mv.year, 1999);

  const opus = cat(ascii('OggS'), new Uint8Array(20), ascii('OpusTags'),
    vorbisCommentBody(['TITLE=Opus Song', 'ALBUM=Opus Album']));
  const mo = await parseOgg(sourceOf(opus));
  check('opus title', mo.title, 'Opus Song');
  check('opus album', mo.album, 'Opus Album');
}

// ------------------------------------------------------------------ MP4

function atom(type, payload) { return cat(u32be(payload.length + 8), ascii(type), payload); }
function dataAtom(typeCode, payload) { return atom('data', cat(u32be(typeCode), u32be(0), payload)); }
function textAtom(type, text) { return atom(type, dataAtom(1, new Uint8Array(Buffer.from(text, 'utf8')))); }

async function testMp4() {
  console.log('MP4 / M4A atoms');
  const ilst = atom('ilst', cat(
    textAtom('\xA9nam', 'Teardrop'),
    textAtom('\xA9ART', 'Massive Attack'),
    textAtom('\xA9alb', 'Mezzanine'),
    textAtom('aART', 'Massive Attack'),
    textAtom('\xA9day', '1998-04-20'),
    textAtom('\xA9gen', 'Trip-Hop'),
    // iTunes packs these as: reserved(2) number(2) total(2) reserved(2).
    atom('trkn', dataAtom(0, Uint8Array.from([0, 0, 0, 4, 0, 11, 0, 0]))),
    atom('disk', dataAtom(0, Uint8Array.from([0, 0, 0, 1, 0, 1, 0, 0]))),
    atom('covr', dataAtom(13, JPEG)),
  ));
  const meta = atom('meta', cat(u32be(0), ilst));
  const file = cat(atom('ftyp', ascii('M4A -----')), atom('moov', atom('udta', meta)), atom('mdat', new Uint8Array(64)));
  const m = await parseMp4(sourceOf(file));
  check('mp4 title', m.title, 'Teardrop');
  check('mp4 artist', m.artist, 'Massive Attack');
  check('mp4 album', m.album, 'Mezzanine');
  check('mp4 albumArtist', m.albumArtist, 'Massive Attack');
  check('mp4 year', m.year, 1998);
  check('mp4 genre', m.genre, 'Trip-Hop');
  check('mp4 track (packed)', m.trackNumber, 4);
  check('mp4 disc (packed)', m.discNumber, 1);
  check('mp4 art mime', m.artwork?.mimeType, 'image/jpeg');
  check('mp4 art bytes', Array.from(m.artwork?.bytes ?? []), Array.from(JPEG));
  check('rejects non-mp4', await parseMp4(sourceOf(ascii('xxxxNOPExxxx'))), null);
}

async function testMalformed() {
  console.log('Malformed input must not throw');
  const cases = [
    ['truncated id3 header', cat(ascii('ID3'), Uint8Array.from([3, 0, 0]))],
    ['id3 oversized frame', id3v2([cat(ascii('TIT2'), u32be(99999), Uint8Array.from([0, 0]), ascii('x'))])],
    ['flac bad block length', cat(ascii('fLaC'), Uint8Array.from([0x84]), u24be(0xffffff))],
    ['mp4 zero-size atom', cat(atom('ftyp', ascii('M4A ')), cat(u32be(0), ascii('moov')))],
    ['random noise', Uint8Array.from(Array.from({ length: 200 }, (_, i) => (i * 37) % 256))],
  ];
  for (const [label, bytes] of cases) {
    for (const [name, fn] of [['id3v2', parseId3v2], ['flac', parseFlac], ['ogg', parseOgg], ['mp4', parseMp4], ['id3v1', parseId3v1]]) {
      checks += 1;
      try { await fn(sourceOf(bytes)); } catch (e) {
        failures += 1;
        console.log(`  FAIL ${name} threw on ${label}: ${e.message}`);
      }
    }
  }
}

for (const t of [testId3v23, testId3v24Utf8Synchsafe, testId3v24Utf16, testId3v22,
  testUnsynchronisation, testNoTag, testId3v1, testFlac, testOgg, testMp4, testMalformed]) {
  await t();
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) { console.log(`${failures} FAILED`); process.exit(1); }

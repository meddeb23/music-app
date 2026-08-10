import {
  cleanTagText,
  decodeUtf8,
  matchesAscii,
  parseYear,
  readAscii,
  readUint32BE,
} from './binary';
import type { ByteSource } from './byteSource';
import type { ParsedMetadata } from './types';

/**
 * MP4 / M4A metadata.
 *
 * MP4 is a tree of "atoms" (aka boxes), each `[uint32 size][4-char type]`
 * followed by its payload. Tags live at
 * `moov → udta → meta → ilst`, and each tag atom wraps a `data` atom holding
 * the actual value.
 */

/** Atom header: 4-byte size + 4-byte type. */
const HEADER_SIZE = 8;

/** Guards against a corrupt size field turning into a huge read. */
const MAX_ATOM_BYTES = 4 * 1024 * 1024;

/** Only these atoms contain children we need to descend into. */
const CONTAINER_ATOMS = new Set(['moov', 'udta', 'meta', 'ilst']);

/**
 * iTunes-style tag atom names. `©` is `0xA9`, which is why these read oddly.
 * `----` (freeform) and sort-order variants are deliberately ignored.
 */
const ATOM_FIELDS: Record<string, keyof ParsedMetadata> = {
  '\xA9nam': 'title',
  '\xA9ART': 'artist',
  '\xA9alb': 'album',
  aART: 'albumArtist',
  '\xA9day': 'year',
  '\xA9gen': 'genre',
  gnre: 'genre',
  trkn: 'trackNumber',
  disk: 'discNumber',
  covr: 'artwork',
};

/**
 * `data` atom well-known types. We only distinguish text from binary and the
 * two image formats.
 */
const DATA_TYPE_UTF8 = 1;
const DATA_TYPE_JPEG = 13;
const DATA_TYPE_PNG = 14;

type DataAtom = {
  typeCode: number;
  payload: Uint8Array;
};

/**
 * Finds the `data` atom inside a tag atom's payload and returns its type code
 * and value bytes (skipping the 4-byte type and 4-byte locale fields).
 */
function readDataAtom(atomPayload: Uint8Array): DataAtom | null {
  let cursor = 0;

  while (cursor + HEADER_SIZE <= atomPayload.length) {
    const size = readUint32BE(atomPayload, cursor);
    const type = readAscii(atomPayload, cursor + 4, 4);
    if (size < HEADER_SIZE || cursor + size > atomPayload.length) return null;

    if (type === 'data') {
      // data atom body: version+flags (4), locale (4), then the value.
      const bodyStart = cursor + HEADER_SIZE + 8;
      if (bodyStart > cursor + size) return null;
      return {
        // The low 24 bits of version+flags carry the well-known type.
        typeCode: readUint32BE(atomPayload, cursor + HEADER_SIZE) & 0x00ffffff,
        payload: atomPayload.subarray(bodyStart, cursor + size),
      };
    }

    cursor += size;
  }

  return null;
}

/** Track/disc numbers are packed big-endian in a small binary blob. */
function readPackedNumber(payload: Uint8Array): number | null {
  // Layout: reserved(2) + number(2) + total(2).
  if (payload.length < 4) return null;
  const value = (payload[2]! << 8) | payload[3]!;
  return value > 0 ? value : null;
}

function applyAtom(metadata: ParsedMetadata, name: string, payload: Uint8Array): void {
  const field = ATOM_FIELDS[name];
  if (!field || metadata[field] !== undefined) return;

  const data = readDataAtom(payload);
  if (!data) return;

  if (field === 'artwork') {
    if (data.payload.length === 0) return;
    const mimeType =
      data.typeCode === DATA_TYPE_PNG
        ? 'image/png'
        : data.typeCode === DATA_TYPE_JPEG
          ? 'image/jpeg'
          : sniffImageMime(data.payload);
    metadata.artwork = { bytes: data.payload, mimeType };
    return;
  }

  if (field === 'trackNumber' || field === 'discNumber') {
    const value = readPackedNumber(data.payload);
    if (value === null) return;
    if (field === 'trackNumber') metadata.trackNumber = value;
    else metadata.discNumber = value;
    return;
  }

  // `gnre` is a 2-byte index into the ID3v1 genre list rather than text; we let
  // the textual `©gen` win and skip the numeric form.
  if (name === 'gnre') return;

  if (data.typeCode !== DATA_TYPE_UTF8 && data.payload.length === 0) return;
  const text = cleanTagText(decodeUtf8(data.payload));
  if (!text) return;

  switch (field) {
    case 'year': {
      const year = parseYear(text);
      if (year !== null) metadata.year = year;
      return;
    }
    case 'title':
      metadata.title = text;
      return;
    case 'artist':
      metadata.artist = text;
      return;
    case 'album':
      metadata.album = text;
      return;
    case 'albumArtist':
      metadata.albumArtist = text;
      return;
    case 'genre':
      metadata.genre = text;
      return;
    default:
      return;
  }
}

/** Identifies an image from its magic bytes when the tag didn't say. */
function sniffImageMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (bytes.length >= 8 && bytes[0] === 0x89 && matchesAscii(bytes, 1, 'PNG')) {
    return 'image/png';
  }
  return null;
}

/**
 * Walks the atom tree depth-first, descending into containers and handing tag
 * atoms to `applyAtom`.
 *
 * Reads each atom header individually rather than slurping the file, so a large
 * `mdat` (the actual audio) is skipped by arithmetic instead of being read.
 */
async function walkAtoms(
  source: ByteSource,
  metadata: ParsedMetadata,
  start: number,
  end: number,
  depth: number,
): Promise<void> {
  if (depth > 8) return;

  let cursor = start;

  while (cursor + HEADER_SIZE <= end) {
    const header = await source.read(cursor, HEADER_SIZE);
    if (header.length < HEADER_SIZE) return;

    let size = readUint32BE(header, 0);
    const type = readAscii(header, 4, 4);
    let bodyStart = cursor + HEADER_SIZE;

    if (size === 0) {
      // Size 0 means "extends to end of file".
      size = end - cursor;
    } else if (size === 1) {
      // Size 1 means a 64-bit size follows the type field. We only need the low
      // 32 bits — atoms above 4GB are audio data we're skipping anyway.
      const extended = await source.read(cursor + HEADER_SIZE, 8);
      if (extended.length < 8) return;
      size = readUint32BE(extended, 4);
      bodyStart += 8;
    }

    if (size < HEADER_SIZE || cursor + size > end) return;

    if (CONTAINER_ATOMS.has(type)) {
      // `meta` has a 4-byte version/flags field before its children.
      const childStart = type === 'meta' ? bodyStart + 4 : bodyStart;
      await walkAtoms(source, metadata, childStart, cursor + size, depth + 1);
    } else if (ATOM_FIELDS[type] !== undefined) {
      const payloadLength = cursor + size - bodyStart;
      if (payloadLength > 0 && payloadLength <= MAX_ATOM_BYTES) {
        applyAtom(metadata, type, await source.read(bodyStart, payloadLength));
      }
    }

    cursor += size;
  }
}

/**
 * Parses an MP4/M4A file. Returns null when the `ftyp` signature is missing.
 */
export async function parseMp4(source: ByteSource): Promise<ParsedMetadata | null> {
  const header = await source.read(0, 12);
  // `ftyp` is at offset 4, after that atom's size field.
  if (header.length < 12 || !matchesAscii(header, 4, 'ftyp')) return null;

  const metadata: ParsedMetadata = {};
  await walkAtoms(source, metadata, 0, source.size, 0);
  return metadata;
}

import {
  cleanTagText,
  decodeUtf8,
  matchesAscii,
  parseLeadingNumber,
  parseYear,
  readUint24BE,
  readUint32BE,
  readUint32LE,
} from './binary';
import type { ByteSource } from './byteSource';
import type { ParsedMetadata } from './types';

/**
 * FLAC and Ogg metadata, both of which carry tags as **Vorbis comments**:
 * a count followed by length-prefixed `KEY=value` strings in UTF-8.
 *
 * The containers differ only in how those comments are framed — FLAC uses
 * metadata blocks, Ogg uses pages — so both funnel into `applyVorbisComments`.
 */

/** Cap on a single metadata block, so a corrupt length can't exhaust memory. */
const MAX_BLOCK_BYTES = 3 * 1024 * 1024;

/** FLAC block types we care about. */
const BLOCK_VORBIS_COMMENT = 4;
const BLOCK_PICTURE = 6;

/**
 * Field names are case-insensitive per spec and vary between taggers, so keys
 * are lowercased before lookup.
 */
const FIELD_MAP: Record<string, keyof ParsedMetadata> = {
  title: 'title',
  artist: 'artist',
  album: 'album',
  albumartist: 'albumArtist',
  album_artist: 'albumArtist',
  tracknumber: 'trackNumber',
  track: 'trackNumber',
  discnumber: 'discNumber',
  disc: 'discNumber',
  date: 'year',
  year: 'year',
  originaldate: 'year',
  genre: 'genre',
};

/**
 * Applies one `KEY=value` comment to the accumulating metadata.
 * First value wins, so a later duplicate can't clobber a good one.
 */
function applyComment(metadata: ParsedMetadata, comment: string): void {
  const separator = comment.indexOf('=');
  if (separator <= 0) return;

  const key = comment.slice(0, separator).toLowerCase().trim();
  const value = cleanTagText(comment.slice(separator + 1));
  if (!value) return;

  const field = FIELD_MAP[key];
  if (!field || metadata[field] !== undefined) return;

  switch (field) {
    case 'year': {
      const year = parseYear(value);
      if (year !== null) metadata.year = year;
      return;
    }
    case 'trackNumber': {
      const numeric = parseLeadingNumber(value);
      if (numeric !== null && numeric > 0) metadata.trackNumber = numeric;
      return;
    }
    case 'discNumber': {
      const numeric = parseLeadingNumber(value);
      if (numeric !== null && numeric > 0) metadata.discNumber = numeric;
      return;
    }
    case 'title':
      metadata.title = value;
      return;
    case 'artist':
      metadata.artist = value;
      return;
    case 'album':
      metadata.album = value;
      return;
    case 'albumArtist':
      metadata.albumArtist = value;
      return;
    case 'genre':
      metadata.genre = value;
      return;
    default:
      return;
  }
}

/**
 * Reads a Vorbis comment block: little-endian vendor string, then a count and
 * that many length-prefixed comments.
 */
function applyVorbisComments(metadata: ParsedMetadata, block: Uint8Array): void {
  if (block.length < 8) return;

  let cursor = 0;
  const vendorLength = readUint32LE(block, cursor);
  cursor += 4 + vendorLength;
  if (cursor + 4 > block.length) return;

  const count = readUint32LE(block, cursor);
  cursor += 4;

  // Each comment needs at least its 4-byte length prefix; anything claiming
  // more than that many is corrupt.
  const limit = Math.min(count, Math.floor((block.length - cursor) / 4));

  for (let i = 0; i < limit; i += 1) {
    if (cursor + 4 > block.length) return;
    const length = readUint32LE(block, cursor);
    cursor += 4;
    if (length < 0 || cursor + length > block.length) return;

    applyComment(metadata, decodeUtf8(block.subarray(cursor, cursor + length)));
    cursor += length;
  }
}

/**
 * Reads a FLAC `PICTURE` block, which is the same layout as an ID3 `APIC` frame
 * but with big-endian length prefixes instead of NUL terminators.
 */
function parseFlacPicture(block: Uint8Array): ParsedMetadata['artwork'] {
  // type(4) + mimeLength(4) → the smallest possible header.
  if (block.length < 32) return undefined;

  let cursor = 4; // Skip the picture type.
  const mimeLength = readUint32BE(block, cursor);
  cursor += 4;
  if (mimeLength > block.length - cursor) return undefined;

  const mimeType = decodeUtf8(block.subarray(cursor, cursor + mimeLength)).toLowerCase();
  cursor += mimeLength;
  if (cursor + 4 > block.length) return undefined;

  const descriptionLength = readUint32BE(block, cursor);
  cursor += 4 + descriptionLength;
  // Skip width, height, colour depth, and indexed-colour count.
  cursor += 16;
  if (cursor + 4 > block.length) return undefined;

  const dataLength = readUint32BE(block, cursor);
  cursor += 4;
  if (dataLength <= 0 || cursor + dataLength > block.length) return undefined;

  return {
    bytes: block.subarray(cursor, cursor + dataLength),
    mimeType: mimeType.startsWith('image/') ? mimeType : null,
  };
}

/**
 * Parses a native FLAC file by walking its metadata blocks.
 * Returns null when the file doesn't start with `fLaC`.
 */
export async function parseFlac(source: ByteSource): Promise<ParsedMetadata | null> {
  const magic = await source.read(0, 4);
  if (magic.length < 4 || !matchesAscii(magic, 0, 'fLaC')) return null;

  const metadata: ParsedMetadata = {};
  let cursor = 4;

  // Each block: 1 byte (last-block flag + type), 3 bytes big-endian length.
  for (let guard = 0; guard < 128; guard += 1) {
    const header = await source.read(cursor, 4);
    if (header.length < 4) break;

    const isLast = (header[0]! & 0x80) !== 0;
    const blockType = header[0]! & 0x7f;
    const blockLength = readUint24BE(header, 1);
    cursor += 4;

    if (blockLength > 0 && blockLength <= MAX_BLOCK_BYTES) {
      if (blockType === BLOCK_VORBIS_COMMENT) {
        applyVorbisComments(metadata, await source.read(cursor, blockLength));
      } else if (blockType === BLOCK_PICTURE && !metadata.artwork) {
        const artwork = parseFlacPicture(await source.read(cursor, blockLength));
        if (artwork) metadata.artwork = artwork;
      }
    }

    cursor += blockLength;
    if (isLast) break;
  }

  return metadata;
}

/**
 * Parses an Ogg file's comment header.
 *
 * Ogg splits logical packets across pages; we read a generous prefix and scan it
 * for the codec's comment-header signature. That covers the overwhelmingly
 * common case where the comment header sits in the first page or two, without
 * implementing full page reassembly. Artwork (a base64
 * `METADATA_BLOCK_PICTURE` comment) is intentionally not handled — see R2 notes.
 */
export async function parseOgg(source: ByteSource): Promise<ParsedMetadata | null> {
  const magic = await source.read(0, 4);
  if (magic.length < 4 || !matchesAscii(magic, 0, 'OggS')) return null;

  const prefix = await source.read(0, Math.min(source.size, 64 * 1024));
  const metadata: ParsedMetadata = {};

  // Vorbis marks its comment header with 0x03 followed by "vorbis";
  // Opus uses the literal "OpusTags".
  for (let i = 0; i + 7 < prefix.length; i += 1) {
    if (prefix[i] === 0x03 && matchesAscii(prefix, i + 1, 'vorbis')) {
      applyVorbisComments(metadata, prefix.subarray(i + 7));
      return metadata;
    }
    if (matchesAscii(prefix, i, 'OpusTags')) {
      applyVorbisComments(metadata, prefix.subarray(i + 8));
      return metadata;
    }
  }

  return metadata;
}

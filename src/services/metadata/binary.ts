/**
 * Byte-level primitives for the tag parsers.
 *
 * Text decoding is implemented by hand rather than via `TextDecoder`, whose
 * availability depends on the JS engine's Intl build. Audio tags only need four
 * encodings and they're all simple, so hand-rolling removes a runtime unknown.
 */

// ---------------------------------------------------------------- integers

export function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

export function readUint16LE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset + 1]! << 8) | bytes[offset]!;
}

export function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 16) | (bytes[offset + 1]! << 8) | bytes[offset + 2]!;
}

/** Big-endian uint32. Uses `*` over `<<` to stay correct above 2^31. */
export function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset]! * 0x1000000 +
    ((bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!)
  );
}

export function readUint32LE(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset + 3]! * 0x1000000 +
    ((bytes[offset + 2]! << 16) | (bytes[offset + 1]! << 8) | bytes[offset]!)
  );
}

/**
 * ID3v2 "synchsafe" 28-bit integer: four bytes, each contributing only its low
 * 7 bits, so the encoded size can never contain a `0xFF` byte that an MP3
 * decoder might mistake for a frame sync.
 */
export function readSyncSafeUint32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! & 0x7f) << 21) |
    ((bytes[offset + 1]! & 0x7f) << 14) |
    ((bytes[offset + 2]! & 0x7f) << 7) |
    (bytes[offset + 3]! & 0x7f)
  );
}

// ------------------------------------------------------------------- text

/** ISO-8859-1. Every byte maps directly to the code point of the same value. */
export function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  // Chunked to avoid blowing the argument limit on very long strings.
  const CHUNK = 4096;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    out += String.fromCharCode(...bytes.subarray(i, Math.min(i + CHUNK, bytes.length)));
  }
  return out;
}

/**
 * UTF-8, tolerant of malformed input: any invalid sequence becomes U+FFFD
 * rather than throwing. A corrupt tag should degrade to readable-ish text, not
 * abort a library scan.
 */
export function decodeUtf8(bytes: Uint8Array): string {
  let out = '';
  let i = 0;

  while (i < bytes.length) {
    const byte1 = bytes[i]!;

    if (byte1 < 0x80) {
      out += String.fromCharCode(byte1);
      i += 1;
      continue;
    }

    let codePoint: number;
    let width: number;

    if (byte1 >= 0xc2 && byte1 <= 0xdf) {
      codePoint = byte1 & 0x1f;
      width = 2;
    } else if (byte1 >= 0xe0 && byte1 <= 0xef) {
      codePoint = byte1 & 0x0f;
      width = 3;
    } else if (byte1 >= 0xf0 && byte1 <= 0xf4) {
      codePoint = byte1 & 0x07;
      width = 4;
    } else {
      // Lone continuation byte or an over-long/out-of-range lead byte.
      out += '�';
      i += 1;
      continue;
    }

    if (i + width > bytes.length) {
      out += '�';
      break;
    }

    let valid = true;
    for (let k = 1; k < width; k += 1) {
      const next = bytes[i + k]!;
      if ((next & 0xc0) !== 0x80) {
        valid = false;
        break;
      }
      codePoint = (codePoint << 6) | (next & 0x3f);
    }

    if (!valid || codePoint > 0x10ffff || (codePoint >= 0xd800 && codePoint <= 0xdfff)) {
      out += '�';
      i += 1;
      continue;
    }

    if (codePoint > 0xffff) {
      // Split into a surrogate pair for JS's UTF-16 strings.
      const adjusted = codePoint - 0x10000;
      out += String.fromCharCode(0xd800 + (adjusted >> 10), 0xdc00 + (adjusted & 0x3ff));
    } else {
      out += String.fromCharCode(codePoint);
    }
    i += width;
  }

  return out;
}

/**
 * UTF-16. Honours a leading BOM; without one, assumes the given endianness
 * (ID3v2.4's `UTF-16BE` encoding byte carries no BOM).
 */
export function decodeUtf16(bytes: Uint8Array, defaultLittleEndian = false): string {
  let start = 0;
  let littleEndian = defaultLittleEndian;

  if (bytes.length >= 2) {
    const first = bytes[0]!;
    const second = bytes[1]!;
    if (first === 0xff && second === 0xfe) {
      littleEndian = true;
      start = 2;
    } else if (first === 0xfe && second === 0xff) {
      littleEndian = false;
      start = 2;
    }
  }

  let out = '';
  for (let i = start; i + 1 < bytes.length; i += 2) {
    out += String.fromCharCode(
      littleEndian ? readUint16LE(bytes, i) : readUint16BE(bytes, i),
    );
  }
  return out;
}

/**
 * Decodes an ID3v2 text value using its leading encoding byte.
 *
 * `0` Latin-1 · `1` UTF-16 with BOM · `2` UTF-16BE · `3` UTF-8.
 * Unknown values fall back to Latin-1, which never throws.
 */
export function decodeId3Text(encoding: number, bytes: Uint8Array): string {
  switch (encoding) {
    case 0x01:
      return decodeUtf16(bytes, true);
    case 0x02:
      return decodeUtf16(bytes, false);
    case 0x03:
      return decodeUtf8(bytes);
    default:
      return decodeLatin1(bytes);
  }
}

/**
 * Trims the padding and terminators tags are full of: trailing NULs, then
 * surrounding whitespace. Also drops a stray BOM left by some taggers.
 */
export function cleanTagText(value: string): string {
  return value.replace(/\0+$/g, '').replace(/^﻿/, '').trim();
}

/** Four-character ASCII identifier, as used by ID3 frames and MP4 atoms. */
export function readAscii(bytes: Uint8Array, offset: number, length: number): string {
  return decodeLatin1(bytes.subarray(offset, offset + length));
}

/** True when every byte at `offset` matches the given ASCII signature. */
export function matchesAscii(bytes: Uint8Array, offset: number, signature: string): boolean {
  if (offset + signature.length > bytes.length) return false;
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[offset + i] !== signature.charCodeAt(i)) return false;
  }
  return true;
}

/**
 * Index of the next NUL, honouring UTF-16's two-byte terminator.
 * Returns `-1` when there is none.
 */
export function findTerminator(bytes: Uint8Array, start: number, wide: boolean): number {
  if (wide) {
    for (let i = start; i + 1 < bytes.length; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    }
    return -1;
  }
  for (let i = start; i < bytes.length; i += 1) {
    if (bytes[i] === 0) return i;
  }
  return -1;
}

/** Parses leading digits from values like `"3/12"` or `"07"`. Null when absent. */
export function parseLeadingNumber(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^\s*(\d+)/.exec(value);
  if (!match) return null;
  const parsed = Number.parseInt(match[1]!, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Extracts a 4-digit year from a date string of any common tag shape. */
export function parseYear(value: string | undefined): number | null {
  if (!value) return null;
  const match = /(\d{4})/.exec(value);
  if (!match) return null;
  const year = Number.parseInt(match[1]!, 10);
  return year >= 1000 && year <= 9999 ? year : null;
}

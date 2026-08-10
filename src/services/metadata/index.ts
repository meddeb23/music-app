import { matchesAscii } from './binary';
import { openByteSource, type ByteSource } from './byteSource';
import { parseId3v1, parseId3v2 } from './id3';
import { parseMp4 } from './mp4';
import type { ContainerFormat, ParseResult, ParsedMetadata } from './types';
import { parseFlac, parseOgg } from './vorbis';

export type { EmbeddedArtwork, ParseResult, ParsedMetadata } from './types';
export { openByteSource } from './byteSource';

/**
 * True when a parse produced anything worth keeping. A parser that recognises
 * its container but finds an empty tag returns `{}`, and we'd rather fall
 * through to another strategy than accept nothing.
 */
function hasUsefulMetadata(metadata: ParsedMetadata): boolean {
  return Boolean(metadata.title || metadata.artist || metadata.album || metadata.artwork);
}

/**
 * Detects the container from the file's own magic bytes, which is more reliable
 * than the extension — `.m4a` files are MP4, `.oga` files may be FLAC-in-Ogg,
 * and plenty of files are simply misnamed.
 */
function detectFormat(header: Uint8Array): ContainerFormat {
  if (matchesAscii(header, 0, 'ID3')) return 'id3v2';
  if (matchesAscii(header, 0, 'fLaC')) return 'flac';
  if (matchesAscii(header, 0, 'OggS')) return 'ogg';
  if (header.length >= 8 && matchesAscii(header, 4, 'ftyp')) return 'mp4';
  // A raw MPEG frame sync — an mp3 with no ID3v2 tag, which may still have
  // ID3v1 at the end.
  if (header.length >= 2 && header[0] === 0xff && (header[1]! & 0xe0) === 0xe0) {
    return 'id3v1';
  }
  return 'unknown';
}

/** Runs the parser matching `format`, or null if there isn't one. */
async function runParser(
  format: ContainerFormat,
  source: ByteSource,
): Promise<ParsedMetadata | null> {
  switch (format) {
    case 'id3v2':
      return parseId3v2(source);
    case 'flac':
      return parseFlac(source);
    case 'ogg':
      return parseOgg(source);
    case 'mp4':
      return parseMp4(source);
    default:
      return null;
  }
}

/**
 * Reads embedded metadata for one audio file.
 *
 * Strategy: sniff the container from its magic bytes, run the matching parser,
 * and fall back to ID3v1 at the end of the file when that yields nothing.
 * Never throws — a file that can't be parsed returns an empty result so one bad
 * file can't abort a library scan.
 */
export async function readMetadata(uri: string): Promise<ParseResult> {
  let source: ByteSource | null = null;

  try {
    source = await openByteSource(uri);
    const fileSize = source.size;
    if (fileSize === 0) return { format: 'unknown', metadata: {}, fileSize: 0 };

    const header = await source.read(0, 12);
    const format = detectFormat(header);

    const parsed = await runParser(format, source);
    if (parsed && hasUsefulMetadata(parsed)) {
      return { format, metadata: parsed, fileSize };
    }

    // Either there was no v2 tag, or it was empty. ID3v1 lives in the last 128
    // bytes and is the only remaining option for MPEG audio.
    if (format === 'id3v2' || format === 'id3v1' || format === 'unknown') {
      const legacy = await parseId3v1(source);
      if (legacy && hasUsefulMetadata(legacy)) {
        // Merge so a partial v2 tag keeps whatever it did have.
        return { format: 'id3v1', metadata: { ...legacy, ...(parsed ?? {}) }, fileSize };
      }
    }

    return { format, metadata: parsed ?? {}, fileSize };
  } catch {
    // Unreadable, permission-denied, or malformed past what the parsers tolerate.
    return { format: 'unknown', metadata: {}, fileSize: 0 };
  } finally {
    source?.close();
  }
}

import {
  cleanTagText,
  decodeId3Text,
  decodeLatin1,
  findTerminator,
  matchesAscii,
  parseLeadingNumber,
  parseYear,
  readAscii,
  readSyncSafeUint32,
  readUint32BE,
} from './binary';
import type { ByteSource } from './byteSource';
import type { EmbeddedArtwork, ParsedMetadata } from './types';

/**
 * ID3v2 (mp3) and ID3v1 parsing.
 *
 * Supports v2.2, v2.3 and v2.4. The three differ in ways that matter:
 * frame IDs are 3 characters in v2.2 and 4 afterwards, and frame sizes are
 * plain big-endian integers except in v2.4 where they're synchsafe.
 */

/** ID3v2 header is 10 bytes: "ID3", version, flags, synchsafe size. */
const HEADER_SIZE = 10;

/**
 * Ceiling on how much of the tag we'll read. Tags are usually a few KB, but an
 * embedded cover can push them past a megabyte, and we do want the cover.
 * Beyond this we give up rather than pull half the file into memory.
 */
const MAX_TAG_BYTES = 3 * 1024 * 1024;

const ID3V1_SIZE = 128;

/** v2.3/v2.4 four-character frame IDs → our field names. */
const FRAME_IDS: Record<string, keyof ParsedMetadata> = {
  TIT2: 'title',
  TPE1: 'artist',
  TALB: 'album',
  TPE2: 'albumArtist',
  TRCK: 'trackNumber',
  TPOS: 'discNumber',
  TCON: 'genre',
  TDRC: 'year', // v2.4 recording time
  TYER: 'year', // v2.3 year
  TDRL: 'year', // v2.4 release time
};

/** v2.2 uses three-character IDs. */
const FRAME_IDS_V22: Record<string, keyof ParsedMetadata> = {
  TT2: 'title',
  TP1: 'artist',
  TAL: 'album',
  TP2: 'albumArtist',
  TRK: 'trackNumber',
  TPA: 'discNumber',
  TCO: 'genre',
  TYE: 'year',
};

const NUMERIC_FIELDS = new Set<keyof ParsedMetadata>(['trackNumber', 'discNumber', 'year']);

/**
 * The 148 genres ID3v1 refers to by index. v2 tags also use `(17)` style
 * references, so both paths need this table.
 */
const ID3V1_GENRES = [
  'Blues', 'Classic Rock', 'Country', 'Dance', 'Disco', 'Funk', 'Grunge', 'Hip-Hop', 'Jazz',
  'Metal', 'New Age', 'Oldies', 'Other', 'Pop', 'R&B', 'Rap', 'Reggae', 'Rock', 'Techno',
  'Industrial', 'Alternative', 'Ska', 'Death Metal', 'Pranks', 'Soundtrack', 'Euro-Techno',
  'Ambient', 'Trip-Hop', 'Vocal', 'Jazz+Funk', 'Fusion', 'Trance', 'Classical', 'Instrumental',
  'Acid', 'House', 'Game', 'Sound Clip', 'Gospel', 'Noise', 'AlternRock', 'Bass', 'Soul',
  'Punk', 'Space', 'Meditative', 'Instrumental Pop', 'Instrumental Rock', 'Ethnic', 'Gothic',
  'Darkwave', 'Techno-Industrial', 'Electronic', 'Pop-Folk', 'Eurodance', 'Dream',
  'Southern Rock', 'Comedy', 'Cult', 'Gangsta', 'Top 40', 'Christian Rap', 'Pop/Funk',
  'Jungle', 'Native American', 'Cabaret', 'New Wave', 'Psychadelic', 'Rave', 'Showtunes',
  'Trailer', 'Lo-Fi', 'Tribal', 'Acid Punk', 'Acid Jazz', 'Polka', 'Retro', 'Musical',
  'Rock & Roll', 'Hard Rock', 'Folk', 'Folk-Rock', 'National Folk', 'Swing', 'Fast Fusion',
  'Bebob', 'Latin', 'Revival', 'Celtic', 'Bluegrass', 'Avantgarde', 'Gothic Rock',
  'Progressive Rock', 'Psychedelic Rock', 'Symphonic Rock', 'Slow Rock', 'Big Band',
  'Chorus', 'Easy Listening', 'Acoustic', 'Humour', 'Speech', 'Chanson', 'Opera',
  'Chamber Music', 'Sonata', 'Symphony', 'Booty Bass', 'Primus', 'Porn Groove', 'Satire',
  'Slow Jam', 'Club', 'Tango', 'Samba', 'Folklore', 'Ballad', 'Power Ballad',
  'Rhythmic Soul', 'Freestyle', 'Duet', 'Punk Rock', 'Drum Solo', 'A capella', 'Euro-House',
  'Dance Hall', 'Goa', 'Drum & Bass', 'Club-House', 'Hardcore', 'Terror', 'Indie', 'BritPop',
  'Negerpunk', 'Polsk Punk', 'Beat', 'Christian Gangsta Rap', 'Heavy Metal', 'Black Metal',
  'Crossover', 'Contemporary Christian', 'Christian Rock', 'Merengue', 'Salsa',
  'Thrash Metal', 'Anime', 'Jpop', 'Synthpop',
] as const;

/** Turns `"(17)"` or `"17"` into `"Rock"`; passes real genre names through. */
function resolveGenre(raw: string): string {
  const referenced = /^\((\d+)\)$/.exec(raw) ?? /^(\d+)$/.exec(raw);
  if (referenced) {
    const index = Number.parseInt(referenced[1]!, 10);
    return ID3V1_GENRES[index] ?? raw;
  }
  return raw;
}

/**
 * Reverses ID3v2's "unsynchronisation": a `0xFF 0x00` pair encodes a literal
 * `0xFF` so no byte run can imitate an MP3 frame sync. Rare, but tags that use
 * it parse as garbage if it isn't undone.
 */
function removeUnsynchronisation(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length);
  let outIndex = 0;

  for (let i = 0; i < bytes.length; i += 1) {
    out[outIndex] = bytes[i]!;
    outIndex += 1;
    if (bytes[i] === 0xff && bytes[i + 1] === 0x00) i += 1;
  }

  return out.subarray(0, outIndex);
}

/** Reads an `APIC` (v2.3/2.4) picture frame body. */
function parseApicFrame(body: Uint8Array): EmbeddedArtwork | null {
  if (body.length < 4) return null;

  const encoding = body[0]!;
  const mimeEnd = findTerminator(body, 1, false);
  if (mimeEnd < 0) return null;

  const mimeType = decodeLatin1(body.subarray(1, mimeEnd)) || null;
  // Skip: picture type (1 byte), then a description in the frame's encoding.
  const descriptionStart = mimeEnd + 2;
  const wide = encoding === 0x01 || encoding === 0x02;
  const descriptionEnd = findTerminator(body, descriptionStart, wide);
  if (descriptionEnd < 0) return null;

  const imageStart = descriptionEnd + (wide ? 2 : 1);
  if (imageStart >= body.length) return null;

  return { bytes: body.subarray(imageStart), mimeType: normaliseImageMime(mimeType) };
}

/** Reads a `PIC` (v2.2) picture frame, which uses a 3-char format code. */
function parsePicFrame(body: Uint8Array): EmbeddedArtwork | null {
  if (body.length < 6) return null;

  const encoding = body[0]!;
  const format = readAscii(body, 1, 3).toUpperCase();
  const wide = encoding === 0x01 || encoding === 0x02;
  // Skip encoding (1) + format (3) + picture type (1), then the description.
  const descriptionEnd = findTerminator(body, 5, wide);
  if (descriptionEnd < 0) return null;

  const imageStart = descriptionEnd + (wide ? 2 : 1);
  if (imageStart >= body.length) return null;

  const mimeType = format === 'PNG' ? 'image/png' : format === 'JPG' ? 'image/jpeg' : null;
  return { bytes: body.subarray(imageStart), mimeType };
}

/** Some taggers write `"JPG"` or `"jpeg"` where a MIME type belongs. */
function normaliseImageMime(value: string | null): string | null {
  if (!value) return null;
  const lower = value.toLowerCase().trim();
  if (lower === 'jpg' || lower === 'jpeg' || lower === 'image/jpg') return 'image/jpeg';
  if (lower === 'png') return 'image/png';
  return lower.startsWith('image/') ? lower : null;
}

function assignTextFrame(
  metadata: ParsedMetadata,
  field: keyof ParsedMetadata,
  body: Uint8Array,
): void {
  if (body.length < 1) return;

  const raw = cleanTagText(decodeId3Text(body[0]!, body.subarray(1)));
  if (!raw) return;

  if (field === 'year') {
    const year = parseYear(raw);
    if (year !== null) metadata.year = year;
    return;
  }

  if (NUMERIC_FIELDS.has(field)) {
    const numeric = parseLeadingNumber(raw);
    if (numeric !== null && numeric > 0) {
      if (field === 'trackNumber') metadata.trackNumber = numeric;
      else if (field === 'discNumber') metadata.discNumber = numeric;
    }
    return;
  }

  if (field === 'genre') {
    metadata.genre = resolveGenre(raw);
    return;
  }

  // Remaining fields are plain strings.
  if (field === 'title') metadata.title = raw;
  else if (field === 'artist') metadata.artist = raw;
  else if (field === 'album') metadata.album = raw;
  else if (field === 'albumArtist') metadata.albumArtist = raw;
}

/**
 * Parses an ID3v2 tag if the file starts with one.
 *
 * Returns null when there's no `ID3` magic, so callers can try other
 * containers.
 */
export async function parseId3v2(source: ByteSource): Promise<ParsedMetadata | null> {
  const header = await source.read(0, HEADER_SIZE);
  if (header.length < HEADER_SIZE || !matchesAscii(header, 0, 'ID3')) return null;

  const majorVersion = header[3]!;
  const flags = header[5]!;
  const declaredSize = readSyncSafeUint32(header, 6);
  if (declaredSize <= 0) return null;

  const unsynchronised = (flags & 0x80) !== 0;
  const hasExtendedHeader = (flags & 0x40) !== 0;

  const bodySize = Math.min(declaredSize, MAX_TAG_BYTES);
  const rawBody = await source.read(HEADER_SIZE, bodySize);
  if (rawBody.length === 0) return null;

  const body = unsynchronised ? removeUnsynchronisation(rawBody) : rawBody;

  let cursor = 0;
  if (hasExtendedHeader && body.length >= 4) {
    // v2.4's extended header size is synchsafe and includes itself; v2.3's is a
    // plain integer covering only what follows.
    cursor +=
      majorVersion >= 4 ? readSyncSafeUint32(body, 0) : readUint32BE(body, 0) + 4;
  }

  const idLength = majorVersion <= 2 ? 3 : 4;
  const frameHeaderSize = majorVersion <= 2 ? 6 : 10;
  const frameIds = majorVersion <= 2 ? FRAME_IDS_V22 : FRAME_IDS;
  const pictureFrameId = majorVersion <= 2 ? 'PIC' : 'APIC';

  const metadata: ParsedMetadata = {};

  while (cursor + frameHeaderSize <= body.length) {
    const frameId = readAscii(body, cursor, idLength);

    // A NUL here means we've reached the tag's padding — normal end of frames.
    if (frameId.charCodeAt(0) === 0) break;

    const frameSize =
      majorVersion <= 2
        ? (body[cursor + 3]! << 16) | (body[cursor + 4]! << 8) | body[cursor + 5]!
        : majorVersion >= 4
          ? readSyncSafeUint32(body, cursor + idLength)
          : readUint32BE(body, cursor + idLength);

    const bodyStart = cursor + frameHeaderSize;
    const available = body.length - bodyStart;
    if (frameSize <= 0 || available <= 0) break;

    /*
     * A declared frame size can overrun the data we actually hold, for two
     * reasons worth tolerating rather than bailing on:
     *
     *  - ID3v2.3 applies unsynchronisation across the whole tag, so the body
     *    shrinks when we decode it while the stored sizes do not.
     *  - Truncated and slightly-wrong tags are common in real libraries.
     *
     * Parsing the bytes we do have recovers a title instead of returning
     * nothing, which is what a stricter reading would do.
     */
    const usable = Math.min(frameSize, available);
    const frameBody = body.subarray(bodyStart, bodyStart + usable);

    if (frameId === pictureFrameId) {
      if (!metadata.artwork) {
        const artwork =
          majorVersion <= 2 ? parsePicFrame(frameBody) : parseApicFrame(frameBody);
        if (artwork && artwork.bytes.length > 0) metadata.artwork = artwork;
      }
    } else {
      const field = frameIds[frameId];
      // Only fill a field the first time — earlier frames win over duplicates,
      // and TDRC should beat a legacy TYER that follows it.
      if (field && metadata[field] === undefined) {
        assignTextFrame(metadata, field, frameBody);
      }
    }

    // Once one size has overrun, every offset after it is untrustworthy.
    if (usable < frameSize) break;
    cursor = bodyStart + frameSize;
  }

  return metadata;
}

/**
 * Parses the fixed 128-byte ID3v1 tag at the very end of the file.
 *
 * Only worth calling when ID3v2 found nothing useful: v1 has no album artist,
 * no disc number, no artwork, and hard 30-character limits.
 */
export async function parseId3v1(source: ByteSource): Promise<ParsedMetadata | null> {
  if (source.size < ID3V1_SIZE) return null;

  const tag = await source.read(source.size - ID3V1_SIZE, ID3V1_SIZE);
  if (tag.length < ID3V1_SIZE || !matchesAscii(tag, 0, 'TAG')) return null;

  const field = (offset: number, length: number): string | undefined => {
    const value = cleanTagText(decodeLatin1(tag.subarray(offset, offset + length)));
    return value.length > 0 ? value : undefined;
  };

  const metadata: ParsedMetadata = {
    title: field(3, 30),
    artist: field(33, 30),
    album: field(63, 30),
    year: parseYear(field(93, 4)) ?? undefined,
  };

  // ID3v1.1 repurposes the last two comment bytes as a track number.
  if (tag[125] === 0 && tag[126]! > 0) metadata.trackNumber = tag[126]!;

  const genreIndex = tag[127]!;
  if (genreIndex < ID3V1_GENRES.length) metadata.genre = ID3V1_GENRES[genreIndex];

  return metadata;
}

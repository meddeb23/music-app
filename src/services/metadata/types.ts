/** Raw artwork bytes pulled out of a tag, before any resizing or caching. */
export type EmbeddedArtwork = {
  bytes: Uint8Array;
  /** MIME type as declared by the tag, e.g. `image/jpeg`. Best-effort. */
  mimeType: string | null;
};

/**
 * Everything a tag parser can pull from a file. Every field is optional: tags
 * are frequently partial, and callers layer their own fallbacks on top.
 */
export type ParsedMetadata = {
  title?: string;
  artist?: string;
  album?: string;
  /**
   * The album's credited artist, distinct from the track's. This is what makes
   * compilations group as one album instead of fragmenting per track.
   */
  albumArtist?: string;
  trackNumber?: number;
  discNumber?: number;
  year?: number;
  genre?: string;
  artwork?: EmbeddedArtwork;
};

/** Which container a parser recognised, for logging and debugging. */
export type ContainerFormat = 'id3v2' | 'id3v1' | 'flac' | 'ogg' | 'mp4' | 'unknown';

export type ParseResult = {
  format: ContainerFormat;
  metadata: ParsedMetadata;
  /**
   * File size in bytes, learned while opening the file. Returned here so callers
   * don't need a second open just to stat it. Zero when the file was unreadable.
   */
  fileSize: number;
};

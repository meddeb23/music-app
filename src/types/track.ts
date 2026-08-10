/**
 * A single playable audio file on the device.
 *
 * Fields fall into two groups: those MediaStore gives us for free (uri,
 * filename, duration, timestamps) and those parsed out of the file's own tags
 * (artist, album, artwork, …). Tag fields are nullable because tags are
 * routinely absent or partial — `title` is the exception, always populated,
 * falling back to a cleaned-up filename.
 */
export type Track = {
  /** MediaStore asset id — stable for as long as the file stays put. */
  id: string;
  /** Display title: from tags when present, otherwise derived from the filename. */
  title: string;
  /** Original filename including extension. */
  filename: string;
  /** `file://` or `content://` URI to hand to the audio player. */
  uri: string;
  /** Duration in **seconds** (matches expo-audio and expo-media-library). */
  duration: number;

  artist: string | null;
  album: string | null;
  /** Album's credited artist — what makes compilations group as one album. */
  albumArtist: string | null;
  trackNumber: number | null;
  discNumber: number | null;
  year: number | null;
  genre: string | null;
  /** `file://` URI of the cached cover, or null when the file had none. */
  artworkUri: string | null;

  /** Epoch milliseconds the file was created, when MediaStore knows it. */
  creationTime: number;
  /** Epoch milliseconds the file was last modified. */
  modificationTime: number;
  /** Size in bytes, used to detect changes on rescan. */
  fileSize: number;
};

/**
 * An album, derived from tracks by grouping rather than stored in its own table.
 * Identity is (album title, album artist) — see `albumKey`.
 */
export type Album = {
  /** Composite key, stable across scans. */
  key: string;
  title: string;
  /** Credited album artist, or the sole track artist when there's no tag. */
  artist: string | null;
  trackCount: number;
  /** Combined duration of every track, in seconds. */
  totalDuration: number;
  /** Cover from the first track that had one. */
  artworkUri: string | null;
  year: number | null;
};

/** An artist, likewise derived by grouping. */
export type Artist = {
  name: string;
  trackCount: number;
  albumCount: number;
  artworkUri: string | null;
};

/** A user-created playlist, with aggregates computed on read. */
export type Playlist = {
  id: number;
  name: string;
  description: string | null;
  createdAt: number;
  updatedAt: number;
  trackCount: number;
  /** Combined duration in seconds. */
  totalDuration: number;
  /** Cover from the first track that has one. */
  artworkUri: string | null;
};

/**
 * A playlist the app derives rather than one the user built. Distinguished from
 * `Playlist` because it has no id and can't be edited.
 */
export type AutoPlaylistId = 'favourites' | 'recentlyAdded' | 'mostPlayed' | 'recentlyPlayed';

/** Sort orders offered on the songs list. */
export type TrackSort = 'title' | 'artist' | 'album' | 'dateAdded' | 'duration';

/** Placeholder used wherever a tag is missing, so grouping stays consistent. */
export const UNKNOWN_ARTIST = 'Unknown artist';
export const UNKNOWN_ALBUM = 'Unknown album';

/**
 * Stable identity for an album. Album titles collide constantly ("Greatest
 * Hits"), so the credited artist is part of the key.
 */
export function albumKey(album: string | null, albumArtist: string | null): string {
  return `${(albumArtist ?? UNKNOWN_ARTIST).toLowerCase()}|${(album ?? UNKNOWN_ALBUM).toLowerCase()}`;
}

/** The artist to group a track under: album artist wins, then track artist. */
export function effectiveAlbumArtist(track: Track): string {
  return track.albumArtist ?? track.artist ?? UNKNOWN_ARTIST;
}

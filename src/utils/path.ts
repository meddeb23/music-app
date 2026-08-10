/**
 * Filesystem path helpers for folder view.
 *
 * Track URIs from expo-media-library on Android are always `file://` plus an
 * absolute path — its Android implementation builds them as `"file://$path"`
 * from MediaStore's `DATA` column, so there is no `content://` case to handle
 * here. Everything below assumes that shape and degrades to null rather than
 * throwing if it ever changes.
 */

const FILE_SCHEME = 'file://';

/**
 * Turns a `file://` URI into a plain absolute path, or null for anything else.
 *
 * Percent-decoding matters: paths with spaces and non-ASCII characters arrive
 * encoded, and a folder called `Live Sets` would otherwise read as `Live%20Sets`.
 */
export function pathFromUri(uri: string): string | null {
  if (!uri.startsWith(FILE_SCHEME)) return null;

  const raw = uri.slice(FILE_SCHEME.length);
  if (raw.length === 0) return null;

  try {
    return decodeURIComponent(raw);
  } catch {
    // Malformed percent-escapes — better the encoded path than nothing.
    return raw;
  }
}

/**
 * The directory containing the file a URI points at, without a trailing slash.
 * Null when the URI isn't a usable file path or has no directory part.
 *
 * `file:///storage/emulated/0/Music/Live/a.mp3` → `/storage/emulated/0/Music/Live`
 */
export function folderFromUri(uri: string): string | null {
  const path = pathFromUri(uri);
  if (path === null) return null;

  const lastSlash = path.lastIndexOf('/');
  // No slash at all, or the file sits directly at the filesystem root.
  if (lastSlash <= 0) return lastSlash === 0 ? '/' : null;

  return path.slice(0, lastSlash);
}

/** Last segment of a path — the folder's own name. `/` maps to itself. */
export function folderName(path: string): string {
  if (path === '/') return '/';

  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
  const lastSlash = trimmed.lastIndexOf('/');
  return lastSlash < 0 ? trimmed : trimmed.slice(lastSlash + 1);
}

/**
 * The parent directory of a path, or null at the root.
 *
 * `/storage/emulated/0/Music` → `/storage/emulated/0`
 */
export function parentFolder(path: string): string | null {
  if (path === '/' || path === '') return null;

  const trimmed = path.endsWith('/') ? path.slice(0, -1) : path;
  const lastSlash = trimmed.lastIndexOf('/');
  if (lastSlash < 0) return null;
  if (lastSlash === 0) return '/';

  return trimmed.slice(0, lastSlash);
}

/** Path split into non-empty segments. `/a/b` → `['a', 'b']`. */
export function pathSegments(path: string): string[] {
  return path.split('/').filter((segment) => segment.length > 0);
}

/**
 * Every ancestor of a path, root-first, including the path itself.
 * `/a/b/c` → `['/a', '/a/b', '/a/b/c']`
 */
export function ancestorPaths(path: string): string[] {
  const segments = pathSegments(path);
  const output: string[] = [];
  let current = '';

  for (const segment of segments) {
    current += `/${segment}`;
    output.push(current);
  }
  return output;
}

/**
 * Strips Android's storage prefix for display, so the UI shows `Music/Live`
 * rather than `/storage/emulated/0/Music/Live`.
 *
 * Handles the two shapes Android uses: the emulated primary volume, and
 * removable volumes mounted under `/storage/<VOLUME-ID>`.
 */
export function displayPath(path: string): string {
  const emulated = /^\/storage\/emulated\/\d+\/?/;
  if (emulated.test(path)) {
    const stripped = path.replace(emulated, '');
    return stripped.length > 0 ? stripped : 'Internal storage';
  }

  const sdcard = /^\/sdcard\/?/;
  if (sdcard.test(path)) {
    const stripped = path.replace(sdcard, '');
    return stripped.length > 0 ? stripped : 'Internal storage';
  }

  // Removable volume ids look like `1A2B-3C4D`; keep the id as a hint about
  // which card the music is on.
  const volume = /^\/storage\/([^/]+)\/?/.exec(path);
  if (volume && volume[1] !== 'emulated') {
    const stripped = path.slice(volume[0].length);
    return stripped.length > 0 ? `${volume[1]}/${stripped}` : volume[1]!;
  }

  return path;
}

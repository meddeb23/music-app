import { File, FileMode } from 'expo-file-system';
import * as LegacyFileSystem from 'expo-file-system/legacy';

/**
 * Random-access read over a single audio file.
 *
 * Tag parsing needs a few kilobytes from the start (and, for ID3v1, the last
 * 128 bytes) of files that are often tens of megabytes. Reading whole files
 * would make a library scan unusable, so everything goes through range reads.
 */
export type ByteSource = {
  /** Total file length in bytes. */
  readonly size: number;
  /**
   * Reads up to `length` bytes at `offset`. May return fewer near EOF, and an
   * empty array if `offset` is past the end.
   */
  read(offset: number, length: number): Promise<Uint8Array>;
  /** Releases the underlying handle. Always call this, even on error paths. */
  close(): void;
};

/**
 * Preferred implementation: a native file handle with a settable offset.
 * `readBytes` hands back a `Uint8Array` directly — no base64 round-trip.
 *
 * `readBytes` is synchronous, so callers must keep reads small (we only ever
 * request tag-sized chunks) and yield between files during a batch scan.
 */
function openViaHandle(uri: string): ByteSource {
  const file = new File(uri);
  const handle = file.open(FileMode.ReadOnly);
  const size = handle.size ?? file.size ?? 0;

  return {
    size,
    read(offset: number, length: number): Promise<Uint8Array> {
      if (offset < 0 || offset >= size || length <= 0) {
        return Promise.resolve(new Uint8Array(0));
      }
      handle.offset = offset;
      // Never ask for more than remains; some platforms throw rather than
      // returning a short read.
      return Promise.resolve(handle.readBytes(Math.min(length, size - offset)));
    },
    close() {
      try {
        handle.close();
      } catch {
        // Already closed, or the handle died with the file. Nothing to do.
      }
    },
  };
}

/**
 * Fallback for URIs the `File` API can't open — most likely Android
 * `content://` URIs, which is a real possibility since our track URIs come from
 * MediaStore. The legacy API supports `position`/`length`, so this is still a
 * range read; it just pays a base64 decode.
 */
async function openViaLegacy(uri: string): Promise<ByteSource> {
  const info = await LegacyFileSystem.getInfoAsync(uri);
  const size = info.exists ? info.size : 0;

  return {
    size,
    async read(offset: number, length: number): Promise<Uint8Array> {
      if (offset < 0 || (size > 0 && offset >= size) || length <= 0) {
        return new Uint8Array(0);
      }
      const clamped = size > 0 ? Math.min(length, size - offset) : length;
      const base64 = await LegacyFileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
        position: offset,
        length: clamped,
      });
      return decodeBase64(base64);
    },
    close() {
      // Nothing is held open by the legacy API.
    },
  };
}

/**
 * Opens `uri` for range reads, preferring the native handle and falling back to
 * the legacy base64 path.
 *
 * The fallback exists because whether `File` accepts MediaStore `content://`
 * URIs is unverified on device. If the handle path turns out to work
 * universally, this can be simplified away.
 */
export async function openByteSource(uri: string): Promise<ByteSource> {
  try {
    const source = openViaHandle(uri);
    // A zero size means the handle opened but can't see the file — treat it as
    // a failure so we get a real answer from the fallback.
    if (source.size > 0) return source;
    source.close();
  } catch {
    // Fall through.
  }
  return openViaLegacy(uri);
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Reverse lookup table, built once. `255` marks a non-base64 byte. */
const BASE64_LOOKUP = (() => {
  const table = new Uint8Array(256).fill(255);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Decodes base64 to bytes without depending on `atob` or `Buffer`, neither of
 * which is guaranteed present in a React Native runtime. Skips whitespace and
 * padding rather than rejecting them.
 */
export function decodeBase64(input: string): Uint8Array {
  const out = new Uint8Array(((input.length * 3) >> 2) + 3);
  let outIndex = 0;
  let accumulator = 0;
  let bitsCollected = 0;

  for (let i = 0; i < input.length; i += 1) {
    const value = BASE64_LOOKUP[input.charCodeAt(i)]!;
    if (value === 255) continue;

    accumulator = (accumulator << 6) | value;
    bitsCollected += 6;

    if (bitsCollected >= 8) {
      bitsCollected -= 8;
      out[outIndex] = (accumulator >> bitsCollected) & 0xff;
      outIndex += 1;
    }
  }

  return out.subarray(0, outIndex);
}

/**
 * Formats a duration in seconds as `m:ss`, or `h:mm:ss` past an hour.
 * Negative, NaN, and Infinity all collapse to `0:00` so the UI never shows junk
 * while a track is still loading and duration is not yet known.
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';

  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  const paddedSecs = String(secs).padStart(2, '0');
  if (hrs > 0) return `${hrs}:${String(mins).padStart(2, '0')}:${paddedSecs}`;
  return `${mins}:${paddedSecs}`;
}

/**
 * Turns a filename into a display title: drops the extension, strips a leading
 * track number, and normalises separators. A stopgap until R2 reads real tags.
 *
 * `03 - Aphex Twin_Xtal.mp3` → `Aphex Twin Xtal`
 */
export function titleFromFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, '');
  const withoutTrackNo = withoutExt.replace(/^\s*\d{1,3}\s*[-._)]\s*/, '');
  const cleaned = withoutTrackNo.replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  return cleaned.length > 0 ? cleaned : withoutExt;
}

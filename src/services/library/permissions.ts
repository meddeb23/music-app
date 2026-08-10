import { Linking, Platform } from 'react-native';
// The legacy subpath is deliberate: in SDK 57 the media-library functions
// re-exported from the package root throw at runtime, and only the legacy
// `getAssetsAsync` hands back an asset `uri` in one call (see scanner.ts).
import * as MediaLibrary from 'expo-media-library/legacy';

/**
 * What the app is allowed to read right now.
 *
 * - `unknown`     — not checked yet
 * - `granted`     — full read access to audio
 * - `limited`     — iOS-style partial access; treated as usable but incomplete
 * - `denied`      — refused, but we may ask again
 * - `blocked`     — refused permanently; only a trip to Settings can fix it
 * - `unsupported` — the host app can't grant audio access at all, no matter what
 *                   the user does (see {@link isMissingManifestPermissionError})
 */
export type MediaAccess =
  | 'unknown'
  | 'granted'
  | 'limited'
  | 'denied'
  | 'blocked'
  | 'unsupported';

/**
 * On Android 13+ (API 33) reading music needs the granular `READ_MEDIA_AUDIO`
 * permission; below that it falls under `READ_EXTERNAL_STORAGE`. Passing
 * `['audio']` lets expo-media-library pick the right one per OS version, so we
 * don't branch on `Platform.Version` ourselves.
 */
const GRANULAR: MediaLibrary.GranularPermission[] = ['audio'];

/** We only ever read; never request write access. */
const WRITE_ONLY = false;

/**
 * Detects the one failure that isn't the user's fault: the running app's
 * `AndroidManifest.xml` never declared `READ_MEDIA_AUDIO`, so the permission can
 * never be granted.
 *
 * This is exactly what happens in **Expo Go**, whose manifest we don't control —
 * confirmed on device. A development build (where our `expo-media-library`
 * plugin config applies) declares the permission and works normally.
 *
 * Matched on the message because expo-modules-core raises this as a generic
 * `CodedError` with no distinguishing code to test against.
 */
function isMissingManifestPermissionError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /not declared in AndroidManifest/i.test(message);
}

function toAccess(response: MediaLibrary.PermissionResponse): MediaAccess {
  if (response.granted) {
    return response.accessPrivileges === 'limited' ? 'limited' : 'granted';
  }
  return response.canAskAgain ? 'denied' : 'blocked';
}

/**
 * Checks current access without showing a system dialog.
 *
 * Resolves to `'unsupported'` rather than throwing when the host app can't
 * declare the permission, so callers can explain the situation instead of
 * surfacing a crash.
 */
export async function checkMediaAccess(): Promise<MediaAccess> {
  try {
    return toAccess(await MediaLibrary.getPermissionsAsync(WRITE_ONLY, GRANULAR));
  } catch (error) {
    if (isMissingManifestPermissionError(error)) return 'unsupported';
    throw error;
  }
}

/** Shows the system permission dialog, if the OS still allows asking. */
export async function requestMediaAccess(): Promise<MediaAccess> {
  try {
    return toAccess(await MediaLibrary.requestPermissionsAsync(WRITE_ONLY, GRANULAR));
  } catch (error) {
    if (isMissingManifestPermissionError(error)) return 'unsupported';
    throw error;
  }
}

/**
 * Opens this app's page in system settings — the only recovery path once
 * permission is `blocked`.
 */
export async function openAppSettings(): Promise<void> {
  if (Platform.OS === 'ios') {
    await Linking.openURL('app-settings:');
    return;
  }
  await Linking.openSettings();
}

/** True when we can read enough to attempt a scan. */
export function canScan(access: MediaAccess): boolean {
  return access === 'granted' || access === 'limited';
}

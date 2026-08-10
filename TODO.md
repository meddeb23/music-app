# Music Player — Release Plan

An offline, on-device music player. Reads audio from the phone's storage, reads
embedded metadata (title / artist / album / artwork), and plays it with a full
set of player controls.

- **Platform focus:** Android phones (iOS kept working where free, not a priority)
- **Framework:** React Native via **Expo** — SDK 57, Expo Router, TypeScript strict
- **Runtime target:** **development build** — Expo Go can't read audio files (see below)
- **Network:** none required — fully offline app

---

## Release overview

| Release | Theme | Ships when you can… |
| --- | --- | --- |
| **R1 — v0.1** | Playable skeleton | …open the app, see your songs, and play them with working controls |
| **R2 — v0.2** | Real metadata & library | …see proper titles, artists, albums and album art; browse by album/artist |
| **R3 — v0.4** | Queue & playback modes | …shuffle, repeat, and manage what plays next |
| **R4 — v0.5** | Playlists | …build, edit, and play your own playlists |
| **R4.5 — v0.6** | Folder view | …browse by the folder structure already on your device |
| **R5 — v0.7** | Search | …find any song, artist, album, or playlist instantly |
| **R6 — v1.0** | Polish & ship | …install a signed build that's been through a real QA pass |

### Runtime: a development build is required — settled on device

Two corrections, both confirmed by testing rather than assumption.

**1. Lock-screen controls do *not* need `react-native-track-player`.** The first
version of this plan scheduled that migration for R6. Unnecessary — `expo-audio`
on SDK 57 covers it natively:

- `player.setActiveForLockScreen(active, metadata, options)` — lock-screen and
  notification-shade media controls, with title / artist / album / artwork
- `requestNotificationPermissionsAsync()` — the Android 13+ `POST_NOTIFICATIONS`
  grant those controls need
- `setAudioModeAsync({ shouldPlayInBackground: true })` — background playback

**2. Expo Go can't run this app anyway.** Scanning fails there with:

> You have requested the AUDIO permission, but it is not declared in
> AndroidManifest.

Expo Go's own manifest doesn't declare `READ_MEDIA_AUDIO`, and we don't control
it. No permission prompt, no workaround, nothing the user can toggle — reading
music on Android is simply out of reach in Expo Go. This was the ⏳ risk flagged
in §1.2 and it resolved against us.

So **the app runs on a development build**, where our own manifest applies.
Verified via `expo prebuild`: the generated manifest declares exactly
`READ_MEDIA_AUDIO`, `READ_EXTERNAL_STORAGE` (maxSdkVersion 32),
`POST_NOTIFICATIONS`, `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`,
and `MODIFY_AUDIO_SETTINGS` — with `RECORD_AUDIO` and the photo/write
permissions explicitly blocked.

A dev build behaves like Expo Go once installed (`expo start --dev-client`, same
fast refresh), so day-to-day iteration doesn't change. `eas.json` has a
`development` profile ready; EAS builds it in the cloud, so the missing local
JDK / Android SDK isn't a blocker.

**Expo Go is still useful** for UI work that doesn't touch the library: the app
now detects this case and shows a "Development build required" screen instead of
crashing.

---

# R1 — v0.1 · Playable skeleton

**Goal:** the app finds the music on the phone and plays it. Metadata comes from
MediaStore only (filename, duration) — no tag parsing, no album art yet.
Library is scanned fresh each launch, held in memory.

**Status: code complete; blocked on a development build to finish validation.**
Everything below is written, typechecks, lints, bundles for Android, and passes
`expo-doctor` 20/20. The app has launched on a phone via Expo Go, which proved
the bundle and startup path work — and proved the library scan can't run there.
The remaining ⏳ items need a dev build to confirm.

**The dev build exists.** Built locally in ~30 min:
`android/app/build/outputs/apk/debug/app-debug.apk`. Verified with `apkanalyzer`
to declare `READ_MEDIA_AUDIO`, `POST_NOTIFICATIONS`, both foreground-service
permissions, and `MODIFY_AUDIO_SETTINGS` — with `RECORD_AUDIO` absent.

**Next action: install it on the phone and work the ⏳ list.**

```sh
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
npx expo start --dev-client
```

Rebuild only when native deps or `app.json` native config change — incremental
builds are 1–3 min now that the toolchain is warm. Everything else is fast refresh.

### 1.1 Scaffold
- [x] `create-expo-app` with the TypeScript template — Expo SDK 57
- [x] Expo Router (file-based routing)
- [x] TypeScript strict mode
- [x] ESLint (`eslint-config-expo`) + Prettier
- [x] Folder structure: `app/` (routes), `src/features/`, `src/services/`, `src/ui/`
- [x] Dark theme tokens + shared UI primitives
- [x] App loads on a real Android phone (via the dev build; Expo Go is a dead end here)

### 1.2 Permissions
- [x] Runtime permission request for media access
- [x] Android 13+ `READ_MEDIA_AUDIO` / Android ≤12 `READ_EXTERNAL_STORAGE`, selected by
      passing `granularPermissions: ['audio']` rather than branching on OS version
- [x] Denied state, plus a `blocked` state that deep-links into system settings
- [x] Re-check permission on every rescan (it can be revoked while backgrounded)
- [x] ~~Verify Expo Go grants `READ_MEDIA_AUDIO`~~ — **it does not.** Confirmed on
      device; the app now reports this as an `unsupported` access state and shows a
      "Development build required" screen instead of throwing
- [x] `POST_NOTIFICATIONS` declared, so the media notification can appear on
      Android 13+ *(found missing while auditing the generated manifest)*
- [x] `RECORD_AUDIO` and the photo/write permissions blocked — a music player has
      no business requesting the microphone
- [x] Guard the `requestAccess` / `rescan` promise chains, which could reject
      unhandled from an `onPress`

### 1.3 Storage scan
- [x] Paged enumeration of audio assets via `expo-media-library`
- [x] Filter to supported types: mp3, m4a, m4b, aac, flac, ogg, oga, opus, wav, wma
- [x] Skip junk: tracks under 10s, ringtone / notification / alarm / UI directories
- [x] Scan progress counters surfaced to the UI
- [x] Pull-to-refresh rescan
- [x] Empty state: "no music found on this device"
- [x] Cancel an in-flight scan on unmount; guard against overlapping scans

### 1.4 Playback engine
- [x] `PlayerService` — one long-lived `AudioPlayer` plus a subscribable store
- [x] Play / pause / toggle
- [x] Next / previous (previous restarts the track once past 3s, else steps back)
- [x] Seek — draggable progress bar with live elapsed / remaining labels
- [x] Linear queue from the songs list ("play from here")
- [x] Auto-advance at end of track, guarded against duplicate `didJustFinish` events
- [x] Audio session configured for background playback (`shouldPlayInBackground`)
- [x] Lock-screen / notification controls via `setActiveForLockScreen` — **verified on
      device.** Originally scheduled for R6 behind a `react-native-track-player`
      migration; expo-audio delivered it with no extra dependency
- [x] Background playback survives screen-off — verified on device
- [x] Pause on headphone unplug — verified on device
- [ ] **Known limitation: Instagram (and similar) play over us.** Deferred to R6, see
      "Audio focus" under Known project debt
- [ ] Explicit stop / clear-queue — moved to R3 with the rest of queue management

### 1.5 UI
- [x] Songs list — `FlatList` with fixed row height + `getItemLayout`
- [x] Mini player docked at the bottom
- [x] Full "Now Playing" screen (modal): artwork, title, seek bar, transport controls
- [x] Tap mini player → open Now Playing
- [x] Deterministic per-track placeholder artwork tint, so a long list is scannable
- [x] Loading / scanning, permission, error, and empty states
- [ ] ⏳ Verify the Android hardware back button behaves correctly

### R1 exit criteria
- [x] Fresh install → grant permission → songs appear → tap one → it plays
- [x] Seek, next, previous all work on device
- [x] Verified on a real Android device
- [x] Playback survives locking the screen
- [x] Lock-screen / notification media controls appear and work
- [x] Pause on headphone unplug
- [ ] Not yet exercised, low risk: pause/resume, pull-to-refresh rescan, hardware
      back button, incoming call

**R1 accepted** — core loop proven on hardware. The one open behaviour is filed
under Known project debt.

---

# R2 — v0.2 · Real metadata & library

**Goal:** the library looks like a real music app — correct titles, artists,
albums, album art, and browsable structure. Metadata is parsed once and cached.

### 2.1 Tag parsing (JS-side, no native module)
- [x] Byte-range reads via `File.open()` → `FileHandle` (settable `offset`,
      `readBytes`) — no base64 round-trip, never reads the whole file. Falls back to
      legacy `readAsStringAsync` with `position`/`length` for URIs `File` can't open
- [x] ID3v2.2 / v2.3 / v2.4: title, artist, album, album artist, track no., disc no.,
      year, genre — incl. synchsafe sizes, unsynchronisation, extended headers,
      Latin-1 / UTF-16(BOM) / UTF-16BE / UTF-8
- [x] Vorbis comments (flac / ogg / opus)
- [x] MP4 atoms (m4a), incl. packed `trkn`/`disk` numbers
- [x] ID3v1 / v1.1 fallback with the 148-entry genre table
- [x] Fallbacks: filename → title, "Unknown artist", "Unknown album"
- [x] Batched parsing loop that yields to the event loop, with phase-aware progress
- [x] **79 assertions passing** via `npm run verify:parsers` — synthetic files built
      byte-by-byte per spec, plus malformed-input cases that must not throw

### 2.2 Artwork
- [x] Extract embedded art: ID3 `APIC`/`PIC`, FLAC `PICTURE`, MP4 `covr`
- [x] Cache to disk keyed by **album identity**, not track — a 12-track album writes
      one file instead of twelve
- [x] Feed `artworkUrl` into `setActiveForLockScreen` so art shows on the lock screen
- [x] Placeholder retained, with a deterministic per-item tint
- [x] Treat an evicted cache file as "re-extract next scan", never as an error
- [ ] **Downscale thumbnails** — covers are cached at original size, capped at 4 MB
      each. Needs an image resize; deferred to R6's perf pass
- [ ] Total cache size cap (`cacheSizeBytes()` exists, nothing enforces a limit yet)
- [ ] Folder-level fallback (`cover.jpg` / `folder.jpg` beside the track)
- [ ] Ogg artwork (base64 `METADATA_BLOCK_PICTURE` comment) — not parsed

### 2.3 Persistence
- [x] `expo-sqlite` schema — one `tracks` table; albums and artists are derived with
      `GROUP BY` rather than stored, since the library is read-heavy and every list
      needs the artist name anyway
- [x] Forward-only migration runner keyed on SQLite's own `user_version`, each
      migration atomic
- [x] Indexes on title / artist / album / creation_time / search_text
- [x] Repository layer — no SQL outside `trackRepository.ts`
- [x] WAL journal mode + foreign keys on (R4 playlists will need them)
- [x] Incremental rescan: skip files whose `modification_time` and `parsed_version`
      both match. `PARSER_VERSION` forces a re-parse when the parsers change
- [x] Reconcile deletions — and *skip* reconciliation on a cancelled scan, whose id
      set is incomplete and would delete live tracks
- [x] `search_text` column populated now so R5 is a query, not a migration

### 2.4 Library UI
- [x] Tab group **Songs · Albums · Artists**, mini player docked above the tab bar
      and visible on every tab
- [x] Artwork thumbnails in the songs list
- [x] Albums grid → album detail (cover, totals, disc/track-ordered list, Play)
- [x] Artists list → artist detail, tracks grouped under album headers
- [x] Sort options: title, artist, album, recently added, longest first
- [x] Real artist / album text throughout; Now Playing shows album + year
- [x] Round artwork for artists, track numbers instead of repeated covers on
      album/artist screens
- [x] Cached library renders instantly on launch, then rescans in the background
- [x] Shared `LibraryStateView` so permission / scanning / empty / error states are
      defined once rather than per tab
- [ ] Loading skeletons — currently a spinner with a phase label and counts

### R2 exit criteria
- [x] Typecheck, lint, `expo-doctor` 20/20, 79/79 parser assertions
- [ ] ⏳ Tags and artwork correct across real mp3, flac, m4a files on device
- [ ] ⏳ Second launch is fast — no re-parsing
- [ ] ⏳ Albums and artists group correctly (incl. compilations via album artist)
- [ ] ⏳ Scrolling stays smooth with artwork loading

---

# R2.5 — v0.3 · Material 3 & theming

Unplanned, added after R2 device testing.

### Fixes
- [x] **Mini player was invisible on album/artist screens.** It lived in the tabs
      layout, but those are Stack routes *outside* the tab group, so pushing one
      covered the tab layout and the player with it. Now a `GlobalMiniPlayer` at the
      root: positioned above the tab bar inside tabs, above the safe area on pushed
      screens, hidden on the full player

### Material 3 design system
- [x] M3 token system — role-based colour (`primary` / `primaryContainer` /
      `surfaceContainer*` / `onSurfaceVariant` / `outline`), the M3 shape scale, and
      the M3 type scale. Components ask for roles, never hex
- [x] `useThemedStyles(factory)` — memoised per theme; factories call
      `StyleSheet.create` themselves so style literals keep their types
- [x] Every component migrated off static colours (18 files)
- [x] Tonal elevation rather than stacked shadows — M3's dark-theme convention, and
      it reads far better than grey boxes
- [x] Futuristic pass: floating inset mini-player card, accent glow on the play
      button / seek thumb / artwork, M3 pill indicator on the active tab, larger
      corner radii, drag-handle bottom sheet, filled row for the playing track

### Theming & settings
- [x] Five dark palettes: **Nebula** (violet), **Cryo** (cyan), **Synth** (magenta),
      **Ember** (red), **Mono** (monochrome)
- [x] Settings tab with live palette picker — each row previews itself in its *own*
      colours, not the active theme's
- [x] Persisted in SQLite (migration v2, `settings` key/value table). Deliberately
      not AsyncStorage: that's a native module and would force a rebuild, whereas a
      migration ships in the JS bundle
- [x] Unknown stored palette ids fall back to the default, so a build that changes
      the palette set can't break startup
- [x] Library stats + "Re-read all tags" (force rescan) in settings

### Deferred
- [ ] Light mode — still R6, as agreed. `ColorScheme` is the shape it will fill
- [ ] Material You dynamic colour from wallpaper — needs native access to Android's
      `system_accent*` resources, so it can't be done from JS

---

# R3 — v0.4 · Queue & playback modes

**Goal:** full control over what plays next, and the app remembers where you were.

**Status: code complete, unverified on hardware.** Pure JS — no rebuild needed,
`expo start --dev-client` picks it up.

### Queue model
- [x] Split `queue` (natural order) from `order` (indices into it, in play order),
      with position tracked as an index into `order`. Toggling shuffle then becomes
      rebuilding one array instead of mutating the queue
- [x] All arithmetic extracted to `queue.ts` as pure functions — no player, no
      device, fully testable
- [x] Source context shown in the player and queue ("Album · Mezzanine")
- [x] **45 assertions** via `npm run verify:queue`, including the shuffle-toggle
      round trip and every off-by-one around remove/move

### Modes
- [x] Repeat off → all → one, replacing R1's stop-at-end
- [x] Shuffle with a stable Fisher-Yates order generated once — not re-rolled per
      track. The tapped track leads; the shuffle applies behind it
- [x] Toggling either mid-playback keeps the current track current
- [x] Repeat-one replays on auto-advance but does **not** trap a manual skip

### Queue editing
- [x] Add to queue / play next
- [x] Up Next screen: jump, remove, reorder, clear
- [x] Removing the playing track loads what slid into its place, preserving
      play/pause state
- [x] Drag-to-reorder — added post-1.0 once the rebuild-free constraint no longer
      applied. The move-up/down buttons became `accessibilityActions` instead of
      visible controls

### Entry points
- [x] Shuffle-all on Songs, Album detail, and Artist detail
- [x] Explicit "Play" ignores shuffle and starts at the top, which is what the
      button implies
- [x] Track long-press menu: play next, add to queue, go to album, go to artist,
      plus duration / year / genre

### Session restore
- [x] Queue, order, position, repeat, and shuffle restored on launch — **paused**,
      since reopening an app shouldn't start making noise
- [x] Only track ids are stored; the library stays the source of truth
- [x] Deleted tracks are dropped and `order` remapped onto the survivors, rather
      than discarding the whole queue over one missing file
- [x] Position writes throttled to 5s plus every transition, so twice-a-second
      status ticks don't hammer SQLite

### Near-gapless
- [x] `preload()` the next track, recomputed on every queue or mode change
- [x] Exactly one track ahead, released when it changes

### R3 exit criteria
- [x] Typecheck, lint, 124 logic assertions (79 parser + 45 queue), Android bundle
- [x] Shuffle covers every track once before repeating — verified on device
- [x] Kill the app mid-song → reopen → same track, position, and queue
- [x] Repeat-one loops; manual next still escapes it
- [x] Track transitions sound near-gapless

---

# R4 — v0.5 · Playlists

**Status: code complete, unverified on hardware.** Pure JS — the schema migration
runs inside the app, so no rebuild.

### Schema (migration v3)
- [x] `playlists`, `playlist_tracks`, `favourites`, `play_stats`
- [x] **Fixed a data-loss trap before it could bite:** `upsertTracks` used
      `INSERT OR REPLACE`, and `REPLACE` *deletes* the conflicting row before
      inserting, which fires `ON DELETE CASCADE`. Since a rescan re-parses any file
      whose mtime changed, every retagged track would have been silently stripped
      out of the user's playlists, favourites, and play counts. Now a true
      `ON CONFLICT … DO UPDATE`, which preserves row identity
- [x] Favourites and play stats in their own tables, not columns on `tracks` — the
      scanner owns that row, and user data must not ride along with it
- [x] `playlist_tracks` keyed on a surrogate id, not `(playlist_id, position)`:
      reorders rewrite positions wholesale and a composite key would collide
      mid-update. A track may also legitimately appear twice in one playlist
- [x] Positions kept dense on removal, so reads stay a plain `ORDER BY position`

### Playlists
- [x] Create, rename, delete (with confirmation), description support
- [x] Add tracks from a track long-press, or the whole album / artist at once
- [x] Remove tracks; reorder with an explicit edit mode
- [x] Playlist detail: artwork, track count, total duration, Play, Shuffle
- [x] Empty playlists still listed — `LEFT JOIN`, so one you just created doesn't vanish
- [x] Playlists tab, ordered by most recently updated
- [x] Custom dialogs for create/rename/confirm: `Alert.prompt` is iOS-only and
      Android has no built-in text prompt at all
- [x] Drag-to-reorder — added post-1.0, see R6's deferred list
- [ ] Multi-select on the songs list — long-press and bulk add cover the common cases
- [ ] `.m3u` import / export *(optional, unstarted)*

### Favourites & stats
- [x] Favourite toggle in the track menu and on Now Playing, applied optimistically
- [x] Plays counted when a track *starts*, not finishes — a skip still signals taste
- [x] Restoring a paused session at launch doesn't inflate play counts

### Auto playlists
- [x] Favourites, Recently added, Most played, Recently played
- [x] Defined as data, so the tab and detail screen can't disagree about them
- [x] One detail screen serves both kinds; editing affordances just don't render
      for the derived ones

### R4 exit criteria
- [x] Typecheck, lint, 124 logic assertions, `expo-doctor` 20/20, Android bundle
- [ ] ⏳ Create, populate, reorder, play, and delete a playlist end to end
- [ ] ⏳ Playlists survive a library rescan *(the cascade fix above is what this tests)*
- [ ] ⏳ Favourites persist and appear in the Favourites auto playlist
- [ ] ⏳ Most played / Recently played fill in as you listen

---

# R4.5 — v0.6 · Folder view

**Status: code complete, unverified on hardware.** Pure JS — the migration runs
in-app, so no rebuild.

### Foundation
- [x] **`content://` risk resolved from source, not assumption.** expo-media-library's
      Android implementation builds `localUri = "file://$path"` from MediaStore's
      `DATA` column (`AssetUtils.kt:107`), so track URIs are always a `file://` path
      and folder derivation is safe. No device needed to settle it
- [x] `folder_path` column + index (migration v4), grouped with `GROUP BY` exactly
      like albums
- [x] **Backfilled from the `uri` already in the database** — no file re-read, so an
      existing library gets folder view without a rescan. `PARSER_VERSION` is
      deliberately *not* bumped
- [x] Migration runner extended to allow a JS step, because a pure-SQL `dirname` is a
      `rtrim`/`replace` trick nobody should have to decode later
- [x] Path helpers percent-decode, so `Live%20Sets` reads as `Live Sets`
- [x] `LIKE` wildcards escaped in folder paths — `_` is a wildcard and entirely
      ordinary in folder names, so `My_Music` would otherwise match `MyXMusic`

### Browsing
- [x] Hierarchical tree, not a flat list of leaf directories — intermediate folders
      are synthesised from each leaf's ancestor chain
- [x] Counts roll up, so a folder whose music is three levels down still shows a total
- [x] **Browsing starts at the first interesting folder**, skipping the
      `/storage` → `/emulated` → `/0` chain. The walk stops as soon as a folder holds
      tracks or branches
- [x] Multiple volumes handled — several roots when music is on more than one
- [x] Breadcrumb trail, trimmed to start at the containing root
- [x] Track count and total duration per folder
- [x] Play / Shuffle / add-to-playlist operate on the folder **and its subfolders**,
      which is the useful reading when music is organised by album directory
- [x] Folder as a queue source ("Folder · Music/Live sets")
- [x] Folders containing no music never appear — they're only created from leaves
- [x] **49 assertions** via `npm run verify:folders`

### Navigation change
- [x] Settings moved out of the tab bar to a pushed route, reached from a gear on the
      Songs header. Material 3 caps bottom navigation at five destinations, and
      Folders would have made six

### R4.5 exit criteria
- [x] Typecheck, lint, 173 logic assertions, `expo-doctor` 20/20, Android bundle
- [ ] ⏳ Folder tree matches what a file manager shows
- [ ] ⏳ Browsing starts somewhere useful rather than at `/storage`
- [ ] ⏳ Play-folder includes subfolders
- [ ] ⏳ Existing library gets folders without a rescan (the backfill under test)

---

# R5 — v0.7 · Search

**Status: code complete, unverified on hardware.** Pure JS — `search_text` has been
indexed since R2, so no migration.

- [x] Searches **songs, albums, artists, playlists, and folders**
- [x] Results grouped by type, each with a count
- [x] Debounced input (180ms), with stale responses discarded by request id so a slow
      query can't overwrite a newer one
- [x] Case- and accent-insensitive — "beyonce" finds "Beyoncé", "bjork" finds "Björk"
- [x] Multi-word queries are **AND, not a literal phrase**: "daft discovery" finds the
      album even though those words never appear adjacent in one field
- [x] Three-tier relevance ranking (field prefix → word boundary → mid-word), applied
      in *both* SQL and JS so ordering is consistent across result types
- [x] Play from a result; the queue becomes the matching set, so next/previous walk
      the results
- [x] Recent searches persisted, recorded when a result is *used* rather than on every
      keystroke, de-duplicated case-insensitively
- [x] Empty, no-results, and searching states
- [x] Long-press a result for the usual track actions
- [x] Search reachable from every library tab header
- [x] **36 assertions** via `npm run verify:search`

### Design notes
- **SQL for tracks, JS for everything else.** Tracks are the only collection large
  enough to need an index; albums, artists, playlists and folders number in the tens
  or hundreds, so they're loaded once per session and filtered in JS — which reuses
  the *same* matching and ranking functions rather than reimplementing accent folding
  in SQLite.
- Ranking is duplicated in SQL only so that `LIMIT` keeps the *best* 50 matches rather
  than an arbitrary 50; the tiers mirror `matchRank` exactly.
- `LIKE` patterns escape `%` and `_`, both of which occur in real titles.
- Track results are capped at 50 and the UI **says so** ("214 · showing first 50")
  rather than silently truncating.
- No FTS5: it would mean a virtual table to keep in sync with `tracks`. A leading-`%`
  LIKE is a full index scan, which is well inside frame budget at this scale. FTS5 is
  the upgrade path if a very large library ever proves otherwise.

### R5 exit criteria
- [x] Typecheck, lint, 230 logic assertions, `expo-doctor` 20/20, Android bundle
- [ ] ⏳ Sub-100ms feel on a real library
- [ ] ⏳ Accent-insensitive matching confirmed on device
- [ ] ⏳ All five result types return and navigate correctly

---

# Extras — icon & animated splash

Requested outside the release plan.

### App icon
- [x] Open progress ring with a play triangle aimed through its gap, in the app's own
      Nebula palette
- [x] Generated from one parameterised SVG by `scripts/build-icons.mjs`, with SVG
      sources committed in `assets/icon-source/` so it stays editable
- [x] Every layer produced for its actual job: full-bleed icon, separate adaptive
      background/foreground, flat-white monochrome for Android 13+ themed icons, and a
      heavier-weight favicon
- [x] Sized by **target canvas coverage**, not raw scale — the mark's natural size is
      only ~0.64 of the canvas, which makes scale values badly misleading. A first pass
      using them produced a half-size mark and a far-too-small adaptive foreground
- [x] Verified by compositing the layers under circle, squircle, and themed masks

### Animated splash
- [x] Native splash configured (`expo-splash-screen`) with a background matching the
      app, generated at all densities
- [x] **The native splash cannot animate** — Android draws it from a static drawable
      before any JS exists. So an overlay whose first frame is identical to it takes
      over, and the native one is hidden only *after* the overlay lays out. Hiding it
      earlier flashes the app underneath
- [x] Ring and triangle are **separate assets** so the ring can rotate alone; rotating
      the whole logo would spin the play arrow, which reads as broken. Both come from
      the same geometry at the same coverage, so stacked they reproduce the logo exactly
- [x] React Native's built-in `Animated`, not `reanimated` — a native module wasn't
      worth adding for a 1.1s animation
- [x] Honours the OS reduce-motion setting: straight to the finished logo and a plain
      cross-fade
- [x] Swallows touches while covering the screen, and unmounts when done
- [x] Animated values created with `useState` initialisers rather than
      `useRef(...).current`, since reading a ref during render is what putting the
      value into a style does

### Unverified
- [ ] ⏳ Handoff from native splash to overlay is seamless (no flash, no logo jump)
- [ ] ⏳ Animation reads well at real launch speed
- [ ] ⏳ Reduce-motion path
- [ ] ⏳ Themed (monochrome) icon on Android 13+

---

# R6 — v1.0 · Polish & ship

### Release engineering
- [x] **Release signing fixed.** The Expo template signed `release` with the *debug*
      keystore — an APK that installs but can never be updated by a properly signed
      one. Now a real 2048-bit RSA upload key, valid ~27 years
- [x] Keystore in `~/.android-keystores/` (mode 600) and credentials in
      `~/.gradle/gradle.properties` (mode 600) — **both outside the repository**, so no
      secret is committed or printed
- [x] `plugins/withReleaseSigning.js` injects the signing config at prebuild.
      A plugin rather than a hand edit because `android/` is regenerated, and a manual
      change would be silently reverted — putting debug signing back into a release
      build with no warning
- [x] Missing credentials degrade to debug signing **with a loud Gradle warning**
      rather than failing, so a contributor without the key can still build
- [x] The plugin throws if the template's layout changes, rather than silently
      leaving debug signing in place
- [x] `npm run build:apk` / `build:aab`; version 1.0.0, versionCode 1

### Performance
- [x] Artwork downscaled to 512px on extraction (`expo-image-manipulator`) — a 3000px
      embedded scan decoded to full size is ~40× the memory it needs
- [x] Total artwork cache capped at 96 MB, oldest-first eviction, pruned after any
      scan that parsed something
- [x] Resize failure keeps the original cover rather than losing artwork
- [x] Temporary source file written outside the cache directory, so a failed resize
      can't leave a half-written file that later looks like a valid cover

### Accessibility
- [x] **Row heights scale with the OS font scale** (clamped to 1.6×). This matters
      because `getItemLayout` requires a known row height, so rows can't just grow —
      large system text would have clipped
- [x] `maxFontSizeMultiplier` on those rows, matching the clamp, so text stays inside
      the reserved height
- [x] Accessibility labels, roles, and states throughout; `accessibilityHint` on
      long-pressable rows
- [x] Reduce-motion honoured by the splash animation
- [x] Touch targets padded or given `hitSlop` to reach ~48dp

### Documentation
- [x] `README.md`: features, requirements, dev loop, checks, release build, module
      map, the decisions worth knowing before changing things, known issues

### Quality
- [x] 230 logic assertions across four suites, all runnable without a device
- [x] Typecheck, lint, `expo-doctor` 20/20

### Deferred past v1.0
- [ ] **Audio focus:** apps that don't request focus (Instagram) play over us. Needs
      one device test — if YouTube/Spotify *do* pause us, focus works and there's
      nothing to fix. See Known project debt
- [ ] Light mode — deliberately out of v1.0; the token system has the shape it fills
- [ ] Headset / Bluetooth button handling unverified
- [x] **Drag-to-reorder — done.** Reverses the earlier "no native animation modules"
      decision, deliberately: a real drag gesture cannot be built without
      `reanimated` + `gesture-handler`, so the trade that justified avoiding them no
      longer held. Added `react-native-reorderable-list` on top (pure JS, no third
      native module), in both the Up Next queue and playlist edit mode.
      *Accessibility:* dragging is impossible for screen-reader users and hard with
      limited motor control, so every reorderable row also exposes
      `accessibilityActions` for Move up / Move down
- [ ] `FlashList` if profiling ever demands it (needs a native module)
- [ ] Ogg artwork (base64 `METADATA_BLOCK_PICTURE`)
- [ ] Folder-artwork fallback (`cover.jpg` beside the track)
- [ ] `.m3u` import/export
- [ ] Multi-select on the songs list
- [ ] Memory profiling over long sessions on a real device

### R6 exit criteria
- [x] Signed release APK produced and verified as signed with the upload key
- [ ] ⏳ Release build smoke-tested on device — **minified with ProGuard, unlike every
      build so far**, so this is the one that could differ
- [ ] ⏳ Scroll and scan performance on a 1000+ track library

---

## Decisions worth remembering

**`expo-media-library/legacy`, not the package root.** SDK 57 ships a new
class-based API (`Query`, `Asset`), and the old functions re-exported from the
package root now *throw at runtime*. We use the `/legacy` subpath because
`getAssetsAsync` returns each asset's `uri` in the same call, while the new
`Query.exeForMetadata()` omits `uri` and would need one extra async round-trip
per track — thousands of them on a real library.

**One `AudioPlayer` + a JS queue, not `AudioPlaylist`.** expo-audio's
`AudioPlaylist` manages a queue natively and plays gaplessly, but only
`AudioPlayer` exposes `setActiveForLockScreen`. Lock-screen controls matter more
than native gapless, so the queue lives in JS and we call `replace()` per track.
R3 gets close to gapless with `preload()`.

**`FlatList`, not `FlashList`.** `@shopify/flash-list` contains native code and
is not in Expo Go. Fixed-height rows plus `getItemLayout` gets `FlatList` most of
the way; revisit in R6 only if profiling demands it.

**Hand-rolled `SeekBar` on `PanResponder`.** Every RN slider package needs native
code. Rolling our own also fixes the detail that matters: while dragging, the
incoming position is ignored so the thumb follows the finger instead of being
pulled back by twice-a-second status updates.

**`PlayerService` is a module singleton, not a hook.** `useAudioPlayer` releases
its player when the owning component unmounts, which would kill audio on
navigation. One long-lived player + `useSyncExternalStore` keeps React reading
playback state without owning its lifecycle.

---

## Deferred / out of scope

Streaming or any online source · equalizer / DSP · lyrics · cross-device sync,
accounts, cloud backup · tag *editing* (we only read) · Chromecast / DLNA ·
Android Auto · widgets · playback speed · sleep timer · folder-browsing view

---

## Known project debt

- **Fixed (R3 regression): tapping a mid-list track played the first track.**
  `playQueue` set `orderIndex: 0` unconditionally. With shuffle *off* the play
  order is the identity permutation, so position 0 is `queue[0]` regardless of
  which track was tapped — only the shuffled path, where the tapped track is moved
  to the front, happened to be correct. Affected every list, not just Songs.
  *Lesson:* the 45 queue assertions all passed because `buildOrder` was correct in
  isolation; the defect was in untested glue inside `PlayerService`. The fix moved
  that composition into `buildInitialOrder` in the pure module, and the new
  assertions were confirmed to fail against the old behaviour before being kept.

- **Audio focus: Instagram plays over our audio.** Observed on device. Headphone
  unplug pauses correctly, so the audio session is wired up right.
  *Investigated, don't redo this:* expo-audio's `AudioModule.kt` requests focus on
  `play()` and its `OnAudioFocusChangeListener` pauses us on every loss variant —
  `AUDIOFOCUS_LOSS`, `LOSS_TRANSIENT`, and `LOSS_TRANSIENT_CAN_DUCK` (the last one
  because our `interruptionMode` is `doNotMix`, not `duckOthers`). So the handling
  exists and is aggressive. Android focus is **cooperative**: apps that never
  request focus — Instagram's in-feed video among them — generate no loss callback,
  and there's no API to detect another app making noise. Most music players behave
  the same way.
  *Untested:* whether a well-behaved app (YouTube / Spotify / stock player)
  correctly pauses us. If it doesn't, focus is genuinely broken — check logcat for
  `"Audio focus request failed with:"`. One suspicious detail if so: for `doNotMix`
  the module requests `AUDIOFOCUS_GAIN_TRANSIENT` rather than `AUDIOFOCUS_GAIN`,
  which is the wrong shape for a music player. That's native code, unfixable from JS.

- **react-dom version mismatch.** `expo-router` pulled `react-dom@19.2.8`, which
  wants `react ^19.2.8` against the project's `19.2.3`. npm installs need
  `--legacy-peer-deps` (with `npx expo install`, pass it after a `--` separator).
  Harmless while web isn't a target; fix when Expo aligns the versions.
- Icon and splash are still Expo template placeholders.
- **Expo Go needs the SDK-matched APK.** The Play Store build lags the SDK, so
  SDK 57 needs Expo Go `57.0.3` sideloaded from
  `github.com/expo/expo-go-releases`. Uninstall the Play Store copy first — the
  signatures differ. Moot once the dev build is in use.
- **`android/` is generated, never committed.** It's gitignored; `expo prebuild`
  recreates it and EAS prebuilds in the cloud. Don't hand-edit native files —
  changes belong in `app.json`.

---

## Environment prerequisites — done

Local Android toolchain is installed and has produced a working APK:

- [x] JDK 17 via `brew install openjdk@17` (keg-only at `/opt/homebrew/opt/openjdk@17`)
- [x] Android SDK via `brew install --cask android-commandlinetools`
      → `/opt/homebrew/share/android-commandlinetools`
- [x] `platform-tools`, `platforms;android-36`, `build-tools;36.0.0`, all licenses accepted
- [x] Auto-installed by Gradle on first build (~5 GB, one-time, shared across projects):
      `ndk;27.1.12297006`, `ndk;27.0.12077973`, `build-tools;35.0.0`, `cmake;3.22.1`
- [x] `JAVA_HOME` / `ANDROID_HOME` / `PATH` exported from `~/.zshrc`

Versions come from React Native 0.86's own catalog — compileSdk 36, targetSdk 36,
minSdk 24, buildTools 36.0.0, AGP 8.12.0, Kotlin 2.1.20. Don't guess these; read
`node_modules/react-native/gradle/libs.versions.toml`.

**Docker was considered and rejected:** most Android CI images are `linux/amd64`,
so on this arm64 Mac they'd compile under QEMU emulation, and a container would
re-download the ~5 GB toolchain per run without carefully mounted cache volumes.

---

## Open questions

- [ ] Minimum Android version to support (13 is the permission-model cutoff)

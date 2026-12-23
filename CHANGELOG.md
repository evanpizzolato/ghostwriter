# Changelog

## v0.44.0 — 2026-12-23

### New
- Undo: show an undo bar for 8 seconds after a note is deleted.
- Search: add a search field to the sidebar. It searches titles and note text. Press Cmd+F to open it.
- Sidebar: group notes by day (Today, Yesterday, Previous 7 days, Previous 30 days, Older).
- Bottom bar: show when the open note was last edited.
- Privacy: draw the right-click menus, the heading menu and the tooltips inside the window. Privacy mode then hides them from screen shares. The Look Up item is removed because macOS draws it in a separate window.
- Updates: show update messages inside the window, not in macOS dialogs. A manual check now shows when a download starts.
- Logo: add eyes to the ghost in the app icon.
- Menu bar: use a new ghost icon with eyes and folds.
- Opacity: use the same transparency for the sidebar and the note.
- Sidebar: use a medium weight and dark grey for the notes that are not selected.
- Privacy: turn on Privacy mode each time the app starts.
- Font: use the system font for all text in the app.

### Performance
- Typing: update only the text and rows that change. Do not rebuild the sidebar or copy the full note on each key.
- Note switching: clean the note content before it goes into the editor.
- Saving: write notes in the background. The app does not stop during a save.
- Launch: load the update module 5 seconds after launch, and read the notes file one time.
- Opacity slider: remove the delay between the slider and the window.

### Reliability
- Save the last text when the app quits or the window closes.
- Write `notes.json` to a temporary file first, so an interrupted save cannot damage it.
- Keep a backup of the notes from the last good launch. Load the backup if `notes.json` is damaged.
- Reload the page if it crashes. Do not open a dropped file in place of the notes.

### Fixes
- Import: add the file as a new note. Do not replace the open note. Keep the line breaks of text files.
- Guide note: do not add it again after it is deleted. Do not remove changes to it.
- Heading 1: always start a body line after Return.
- Save status: do not stay on "Saving..." after a note switch.
- Opacity slider: update the blue fill when the opacity changes from a menu or shortcut.

### Dependencies
- Update Electron from 37.4.0 to 43.10.1. This includes the fix for slow window drawing on macOS 26. macOS 12 is still supported.
- Update electron-updater and electron-builder.
- Remove unused images and languages from the app package.

## v0.42.2 — 2026-05-25

Editor paste + heading-formatting fixes.

### Fixes
- Pasting from external sources (browsers, Docs, Word) no longer dumps raw foreign styling into the editor. A new paste handler sanitizes incoming HTML: strips inline `style`/class/attrs, maps `<h1>`–`<h6>` onto the app's `heading1`–`heading4` blocks, converts `<p>`/`<div>` to body blocks, and preserves only `b/strong/i/em/u/br/span/a` inline tags. Plain-text paste falls through to line-split body blocks.
- Re-picking a heading level on previously-pasted text now actually overrides the source styling. `applyStyleToBlock` clears `font-size`/`line-height`/`font-weight`/`font-family` from descendant inline spans so the block's style isn't shadowed by leftover formatting.
- Pressing Return on a Heading 1 line no longer accidentally demotes the heading itself. The auto-demote-to-body logic now only fires when the cursor truly moved into a new block.
- Restyling a block no longer bleeds into adjacent or nested blocks. `collectBlocksFromRange` returns innermost blocks only, and the descendant-style stripper skips elements that carry their own `data-font-style`.

## v0.41.0 — 2026-05-21

Polish pass on cold-start visuals.

### Cold start
- Window now stays fully invisible while the renderer hydrates notes and lays out the UI, then fades in (chrome + content together) over ~100ms. Replaces the prior `ready-to-show` reveal, which fired before content was settled and let the macOS traffic-light buttons appear over an empty transparent window.
- Reveal is gated on a new `renderer-ready` IPC signal, with a 2 s failsafe that force-shows at full opacity if the signal never arrives.

### Fixes
- Editor scrollbar thumb is visible again. The thumb had the same color as the track in v0.40, so it disappeared against the track even though scrolling worked. Thumb now uses `rgba(0,0,0,0.1)` on a transparent track, matching the sidebar.

## v0.40.0 — 2026-05-21

First release-quality build. Adds production packaging, hardening, and a real installer experience. Signed with Developer ID and notarized by Apple.

### Packaging
- Build pipeline rewritten: `npm run dist-mac` now produces signed, ready-to-notarize DMGs for both `arm64` and `x64`.
- Codesigning is automatic during build (Developer ID from `package.json > build.mac.identity`).
- `notarize.sh` collapses the three legacy per-arch sign scripts into one notarize+staple step that runs against the existing `ghostwriter-notarize` keychain profile.
- DMG installer now ships with a styled background (ghost watermark + arrow between the app icon and `Applications` shortcut) at 1× and 2× (Retina).
- `build.files` allowlist keeps docs, markdown, and signing scripts out of the packaged `.app`.

### Hardening
- Strict Content Security Policy meta on `index.html`.
- `BrowserWindow` now uses `show: false` + `ready-to-show` so the transparent window doesn't flash on cold start.
- Click-through state consolidated into a single source of truth in `main.js`; menu, tray, and `Cmd+Shift+T` global shortcut stay in sync without walking the menu hierarchy.
- Tray icon switched from an inline base64 placeholder to a real macOS template image (`build/trayTemplate.png` + `@2x`). Auto-inverts on light/dark menu bars.
- Contenteditable placeholder now renders via `data-placeholder` + CSS `:empty::before` (the native `placeholder` attribute is ignored on `<div contenteditable>`).

### Repo hygiene
- Added `.gitignore`; `node_modules/`, `dist/`, and `.DS_Store` no longer tracked.
- Removed obsolete top-level files (`complete_project.md`, `temp_icon.svg`, `create_temp_icon.sh`); moved Apple Developer reference notes into `docs/handoff.md`.
- README rewritten for v0.40 and the new build/notarize flow.

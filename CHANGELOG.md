# Changelog

English is canonical; entries are generated from conventional commits by `pnpm changelog`.

## v0.5.0

### 🚀 Features

- **settings:** Add developer mode showing an Open Devtools menu item (6ef91da)
- **web:** Inject a Content Security Policy into production builds (577a383)

### 🩹 Bug Fixes

- **release:** Exclude the pages artifact from release assets (0b9d4af)
- **update:** Bypass CDN cache when reading self-hosted channel versions (7e10d58)

### 📖 Documentation

- Add AGENTS.md development guidelines (5a6f403)

### 🏡 Chores

- **deps:** Refresh the lockfile (c3b70bf)


## v0.5.0-alpha.2

### 🚀 Features

- **web:** Inject a Content Security Policy into production builds (577a383)

### 🩹 Bug Fixes

- **release:** Exclude the pages artifact from release assets (0b9d4af)
- **update:** Bypass CDN cache when reading self-hosted channel versions (7e10d58)


## v0.5.0-alpha.1

### 🚀 Features

- **settings:** Add developer mode showing an Open Devtools menu item (6ef91da)

### 🏡 Chores

- **deps:** Refresh the lockfile (c3b70bf)


## v0.4.0

### 🚀 Features

- **update:** Show stable and alpha versions in the update dialog (9dd6c2c)
- **settings:** Add mirror-only update download source (0a17348)
- **release:** Publish alpha channel files to the self-hosted update source (65700a5)
- **release:** Route mirror download links through an EdgeOne redirect (859dbe9)
- Allow cancelling update downloads (d997e33)
- **i18n:** Add Traditional Chinese support (984ce39)
- **update:** Let users choose between stable and alpha versions (b9a7287)
- **update:** Copy download URL to clipboard on click (3e2baba)
- **update:** Probe mirrors in ordered groups with a shorter timeout (fd8f0b5)
- **update:** Mock update checks in dev and rebuild the channel cards (58c5c7b)
- **update:** Prefer a CNB release mirror over GitHub proxies (7ec3fc9)
- **update:** Show a copy tooltip on the download link (9acb1b2)
- **release:** Keep only the latest stable and alpha installers on CNB (a3959a8)
- **theme:** Add sakura, forest, twilight and amber presets (c4477af)

### 🩹 Bug Fixes

- **update:** Check the alpha channel when using self-hosted metadata (9abd623)
- Speed up launch when opening md files via double-click (2788785)
- **release:** Switch GitHub mirror to v4 proxy endpoint (5fa90ce)
- **i18n:** Add missing Traditional Chinese update cancel strings (ffa3f22)
- **tabs:** Keep the double-clicked file's tab active after session restore (e717559)
- **release:** Stream CNB uploads past fetch's 300s timeout (5e11016)
- **update:** Prefer the freshly checked channel version over cached feed values (b2fc807)

### ♻️ Refactoring

- Centralize project repository and update source configuration (003cead)
- **release:** Deduplicate download link URL construction (34ca79f)
- **update:** Check alpha and latest independently and drop channel radios (c545ccf)

### 📖 Documentation

- **infra:** Make the EdgeOne redirect page English-first (caf130b)
- Align update channel and release note wording (d414de5)
- **release:** Explain why the CNB mirror job skips macOS (9b97324)

### 🏡 Chores

- **deps:** Bump pnpm to 12.23.0 (a4a4f45)
- **deps:** Refresh the lockfile (0247cbf)
- **i18n:** Drop unused translation keys (97d4c03)
- **dev:** Add cross-platform mock-update scripts (1599807)
- **build:** Restore desktop manifest after version injection (d350da9)
- Update pnpm to 12.31.0 (f59da06)

### 🎨 Styles

- **i18n:** Collapse wrapped string literals in zh-TW locale (2890c7c)
- **update:** Put the channel state on its own line (5de2998)
- **update:** Put source and download address on separate lines (eafcab3)
- **statusbar:** Drop the platform label (cf55282)

### 🤖 CI

- **release:** Split desktop packaging per platform and parallelize pages (f038387)


## v0.4.0-rc.1

### 🚀 Features

- **theme:** Add sakura, forest, twilight and amber presets (c4477af)

### 🏡 Chores

- Update pnpm to 12.31.0 (f59da06)

### 🎨 Styles

- **update:** Put source and download address on separate lines (eafcab3)
- **statusbar:** Drop the platform label (cf55282)


## v0.4.0-alpha.9

### 🩹 Bug Fixes

- **update:** Prefer the freshly checked channel version over cached feed values (b2fc807)


## v0.4.0-alpha.8

### 🚀 Features

- **update:** Show a copy tooltip on the download link (9acb1b2)
- **release:** Keep only the latest stable and alpha installers on CNB (a3959a8)

### 📖 Documentation

- **release:** Explain why the CNB mirror job skips macOS (9b97324)

### 🎨 Styles

- **update:** Put the channel state on its own line (5de2998)

### 🤖 CI

- **release:** Split desktop packaging per platform and parallelize pages (f038387)


## v0.4.0-alpha.7

### 🚀 Features

- **update:** Prefer a CNB release mirror over GitHub proxies (7ec3fc9)


## v0.4.0-alpha.6

### ♻️ Refactoring

- **update:** Check alpha and latest independently and drop channel radios (c545ccf)

### 📖 Documentation

- Align update channel and release note wording (d414de5)

### 🏡 Chores

- **build:** Restore desktop manifest after version injection (d350da9)


## v0.4.0-alpha.5

### 🩹 Bug Fixes

- **tabs:** Keep the double-clicked file's tab active after session restore (e717559)


## v0.4.0-alpha.4

### 🚀 Features

- **update:** Let users choose between stable and alpha versions (b9a7287)
- **update:** Copy download URL to clipboard on click (3e2baba)
- **update:** Probe mirrors in ordered groups with a shorter timeout (fd8f0b5)
- **update:** Mock update checks in dev and rebuild the channel cards (58c5c7b)

### 🩹 Bug Fixes

- **release:** Switch GitHub mirror to v4 proxy endpoint (5fa90ce)
- **i18n:** Add missing Traditional Chinese update cancel strings (ffa3f22)

### 🏡 Chores

- **i18n:** Drop unused translation keys (97d4c03)
- **dev:** Add cross-platform mock-update scripts (1599807)

### 🎨 Styles

- **i18n:** Collapse wrapped string literals in zh-TW locale (2890c7c)


## v0.4.0-alpha.3

### 🚀 Features

- Allow cancelling update downloads (d997e33)
- **i18n:** Add Traditional Chinese support (984ce39)

### 🏡 Chores

- **deps:** Bump pnpm to 12.23.0 (a4a4f45)
- **deps:** Refresh the lockfile (0247cbf)


## v0.4.0-alpha.2

### 🩹 Bug Fixes

- Speed up launch when opening md files via double-click (2788785)


## v0.4.0-alpha.1

### 🚀 Features

- **update:** Show stable and alpha versions in the update dialog (9dd6c2c)
- **settings:** Add mirror-only update download source (0a17348)
- **release:** Publish alpha channel files to the self-hosted update source (65700a5)
- **release:** Route mirror download links through an EdgeOne redirect (859dbe9)

### 🩹 Bug Fixes

- **update:** Check the alpha channel when using self-hosted metadata (9abd623)

### ♻️ Refactoring

- Centralize project repository and update source configuration (003cead)
- **release:** Deduplicate download link URL construction (34ca79f)

### 📖 Documentation

- **infra:** Make the EdgeOne redirect page English-first (caf130b)


## v0.3.0

### 🚀 Features

- **tabs:** Add delete action to the tab context menu (672997a)
- **web:** Label the reveal action for the platform (27258fe)
- **desktop:** Reveal standalone files in the file manager (e9a1858)
- **tabs:** Rename and delete standalone file tabs (4c74051)
- **desktop:** Add optional New menu entry for Markdown files (f2f9395)
- **update:** Support opting into alpha update checks (a877623)
- **update:** Add a per-check alpha toggle to the update dialog (5051b79)
- **desktop:** Distinguish the dev instance with its own name and icon (f0a5659)

### 🩹 Bug Fixes

- **desktop:** Exclude source maps from packaged app (6d110e4)
- **web:** Stop emitting source maps in production builds (b8708cf)
- **desktop:** Skip the GitHub download when the update came from the self-hosted channel (a7d0fc3)
- **release:** Fail metadata generation on unrewritten installer URLs (13785a4)
- **desktop:** Fetch the electron binary before dev starts (4b15d9c)
- **web:** Use an install-style icon for the PWA install button (197fb71)
- **web:** Treat dismissing the folder picker as cancellation (e4fea5c)
- **desktop:** Move deleted entries to the recycle bin (dd09462)
- **changelog:** Exclude release commits from generated notes (b2ef89b)
- **recent:** Show absolute paths for workspace files and dedupe entries (7f272a1)
- **settings:** Clarify the alpha update hint (f1f4dcd)
- **desktop:** Isolate dev userData from the installed app (1d24ac6)
- **editor:** Keep the slash menu beside the block handle and inside the viewport (08b44ad)
- **editor:** Reserve a gutter so the block handle stays inside the editor (6b284c1)
- **desktop:** Confirm unsaved changes before closing the window (084a02b)
- **web:** Keep the activity rail available on narrow windows (8838f0f)
- **editor:** Make discarding effective when the window close is cancelled (2e6e23e)

### 📖 Documentation

- **comments:** Rewrite remaining Chinese code comments in English (2d47577)
- **editor:** Explain the block handle gutter measurements (4b6949e)

### 📦 Build

- Switch CI to pnpm/setup (a849877)
- Align CI and release workflow structure (6e4c221)

### 🏡 Chores

- **deps:** Centralize shared versions in a pnpm catalog (a3f45cd)
- **deps:** Align katex with the version Milkdown Crepe renders with (b47d5ce)
- **deps:** Bump chokidar to 6 (8c8e3b2)
- **deps:** Align the @types/node catalog specifier (ff398a1)
- **deps:** Switch the icon package to @lucide/vue (988d204)
- **deps:** Update Electron to 45.1.0 (55b213b)
- **deps:** Refresh the lockfile (9ba474a)

### 🎨 Styles

- **editor:** Align slash menu with block handle menu (541685c)


## v0.3.0-alpha.5

### 🚀 Features

- **tabs:** Add delete action to the tab context menu (672997a)
- **web:** Label the reveal action for the platform (27258fe)
- **desktop:** Reveal standalone files in the file manager (e9a1858)
- **tabs:** Rename and delete standalone file tabs (4c74051)
- **desktop:** Add optional New menu entry for Markdown files (f2f9395)
- **update:** Support opting into alpha update checks (a877623)
- **update:** Add a per-check alpha toggle to the update dialog (5051b79)
- **desktop:** Distinguish the dev instance with its own name and icon (f0a5659)

### 🩹 Bug Fixes

- **desktop:** Exclude source maps from packaged app (6d110e4)
- **web:** Stop emitting source maps in production builds (b8708cf)
- **desktop:** Skip the GitHub download when the update came from the self-hosted channel (a7d0fc3)
- **release:** Fail metadata generation on unrewritten installer URLs (13785a4)
- **desktop:** Fetch the electron binary before dev starts (4b15d9c)
- **web:** Use an install-style icon for the PWA install button (197fb71)
- **web:** Treat dismissing the folder picker as cancellation (e4fea5c)
- **desktop:** Move deleted entries to the recycle bin (dd09462)
- **changelog:** Exclude release commits from generated notes (b2ef89b)
- **recent:** Show absolute paths for workspace files and dedupe entries (7f272a1)
- **settings:** Clarify the alpha update hint (f1f4dcd)
- **desktop:** Isolate dev userData from the installed app (1d24ac6)
- **editor:** Keep the slash menu beside the block handle and inside the viewport (08b44ad)
- **editor:** Reserve a gutter so the block handle stays inside the editor (6b284c1)
- **desktop:** Confirm unsaved changes before closing the window (084a02b)
- **web:** Keep the activity rail available on narrow windows (8838f0f)
- **editor:** Make discarding effective when the window close is cancelled (2e6e23e)

### 📖 Documentation

- **comments:** Rewrite remaining Chinese code comments in English (2d47577)
- **editor:** Explain the block handle gutter measurements (4b6949e)

### 📦 Build

- Switch CI to pnpm/setup (a849877)
- Align CI and release workflow structure (6e4c221)

### 🏡 Chores

- **deps:** Centralize shared versions in a pnpm catalog (a3f45cd)
- **deps:** Align katex with the version Milkdown Crepe renders with (b47d5ce)
- **deps:** Bump chokidar to 6 (8c8e3b2)
- **deps:** Align the @types/node catalog specifier (ff398a1)
- **deps:** Switch the icon package to @lucide/vue (988d204)
- **deps:** Update Electron to 45.1.0 (55b213b)
- **deps:** Refresh the lockfile (9ba474a)

### 🎨 Styles

- **editor:** Align slash menu with block handle menu (541685c)


## v0.3.0-alpha.4

### 🚀 Features

- **tabs:** Add delete action to the tab context menu (672997a)
- **web:** Label the reveal action for the platform (27258fe)
- **desktop:** Reveal standalone files in the file manager (e9a1858)
- **tabs:** Rename and delete standalone file tabs (4c74051)
- **desktop:** Add optional New menu entry for Markdown files (f2f9395)
- **update:** Support opting into alpha update checks (a877623)
- **update:** Add a per-check alpha toggle to the update dialog (5051b79)

### 🩹 Bug Fixes

- **desktop:** Exclude source maps from packaged app (6d110e4)
- **web:** Stop emitting source maps in production builds (b8708cf)
- **desktop:** Skip the GitHub download when the update came from the self-hosted channel (a7d0fc3)
- **release:** Fail metadata generation on unrewritten installer URLs (13785a4)
- **desktop:** Fetch the electron binary before dev starts (4b15d9c)
- **web:** Use an install-style icon for the PWA install button (197fb71)
- **web:** Treat dismissing the folder picker as cancellation (e4fea5c)
- **desktop:** Move deleted entries to the recycle bin (dd09462)
- **changelog:** Exclude release commits from generated notes (b2ef89b)
- **recent:** Show absolute paths for workspace files and dedupe entries (7f272a1)
- **settings:** Clarify the alpha update hint (f1f4dcd)
- **desktop:** Isolate dev userData from the installed app (1d24ac6)

### 📖 Documentation

- **comments:** Rewrite remaining Chinese code comments in English (2d47577)

### 📦 Build

- Switch CI to pnpm/setup (a849877)
- Align CI and release workflow structure (6e4c221)

### 🏡 Chores

- **deps:** Centralize shared versions in a pnpm catalog (a3f45cd)
- **deps:** Align katex with the version Milkdown Crepe renders with (b47d5ce)
- **deps:** Bump chokidar to 6 (8c8e3b2)
- **deps:** Align the @types/node catalog specifier (ff398a1)
- **deps:** Switch the icon package to @lucide/vue (988d204)
- **deps:** Update Electron to 45.1.0 (55b213b)
- **deps:** Refresh the lockfile (9ba474a)

### 🎨 Styles

- **editor:** Align slash menu with block handle menu (541685c)


## v0.3.0-alpha.2

### 🚀 Features

- **tabs:** Add delete action to the tab context menu (672997a)
- **web:** Label the reveal action for the platform (27258fe)
- **desktop:** Reveal standalone files in the file manager (e9a1858)
- **tabs:** Rename and delete standalone file tabs (4c74051)
- **desktop:** Add optional New menu entry for Markdown files (f2f9395)

### 🩹 Bug Fixes

- **desktop:** Exclude source maps from packaged app (6d110e4)
- **web:** Stop emitting source maps in production builds (b8708cf)
- **desktop:** Skip the GitHub download when the update came from the self-hosted channel (a7d0fc3)
- **release:** Fail metadata generation on unrewritten installer URLs (13785a4)
- **desktop:** Fetch the electron binary before dev starts (4b15d9c)
- **web:** Use an install-style icon for the PWA install button (197fb71)
- **web:** Treat dismissing the folder picker as cancellation (e4fea5c)
- **desktop:** Move deleted entries to the recycle bin (dd09462)

### 📦 Build

- Switch CI to pnpm/setup (a849877)
- Align CI and release workflow structure (6e4c221)

### 🏡 Chores

- **deps:** Centralize shared versions in a pnpm catalog (a3f45cd)
- **deps:** Align katex with the version Milkdown Crepe renders with (b47d5ce)
- **deps:** Bump chokidar to 6 (8c8e3b2)
- **deps:** Align the @types/node catalog specifier (ff398a1)
- **deps:** Switch the icon package to @lucide/vue (988d204)
- **deps:** Update Electron to 45.1.0 (55b213b)


## v0.3.0-alpha.1

### 🩹 Bug Fixes

- **desktop:** Exclude source maps from packaged app (6d110e4)
- **web:** Stop emitting source maps in production builds (b8708cf)
- **desktop:** Skip the GitHub download when the update came from the self-hosted channel (a7d0fc3)
- **release:** Fail metadata generation on unrewritten installer URLs (13785a4)
- **desktop:** Fetch the electron binary before dev starts (4b15d9c)
- **web:** Use an install-style icon for the PWA install button (197fb71)
- **web:** Treat dismissing the folder picker as cancellation (e4fea5c)

### 📦 Build

- Switch CI to pnpm/setup (a849877)
- Align CI and release workflow structure (6e4c221)

### 🏡 Chores

- **deps:** Centralize shared versions in a pnpm catalog (a3f45cd)
- **deps:** Align katex with the version Milkdown Crepe renders with (b47d5ce)
- **deps:** Bump chokidar to 6 (8c8e3b2)
- **deps:** Align the @types/node catalog specifier (ff398a1)
- **deps:** Switch the icon package to @lucide/vue (988d204)
- **deps:** Update Electron to 45.1.0 (55b213b)


## v0.2.3

### 🩹 Bug Fixes

- **brand:** Use the approved monogram for the in-app brand mark (ed5a0f8)
- **web:** Replace deprecated apple web app meta tag (832c828)

### 📦 Build

- Reorder the download heading in release notes to English first (0aade1a)


## v0.2.2

### 🚀 Features

- **editor:** Add body spacing density options (affb4d2)
- **update:** Add manual download button to the update dialog (41521a0)

### 🩹 Bug Fixes

- **desktop:** Probe GitHub with a 4s timeout before the update check (06ca0e8)
- **editor:** Tune body spacing levels and table density (a9a9cf7)
- **editor:** Show pointer cursor on links (1ff3b2e)


## v0.2.1

### 🚀 Features

- **menu:** Add copy file name and limit copy path to desktop (2e9b36f)
- **rename:** Rename the current document or tree entry with F2 (27f37e8)
- **tabs:** Create a document by double-clicking the tab strip (20b4d5e)
- **rename:** Rename tree entries inline and follow the work area (e1f1ac7)
- **update:** Show the update source and download address (e5c6781)
- **settings:** Default autosave to off (152cac6)
- **settings:** Add compact, default and comfortable interface density (52a7c98)

### 🩹 Bug Fixes

- **settings:** Right-align the default app button in general settings (69c1ac1)
- **rename:** Stop blur commits from stealing focus back to the old row (d8fcc29)
- **desktop:** Close a running NotaDown before installing over it (c28e799)

### 📖 Documentation

- Document Pages environment branch rule for tag releases (9872885)

### 📦 Build

- Add a divider above the download links in release notes (e0c8e5a)


## v0.2.0

### 🚀 Features

- **settings:** Move auto update check into its own Updates tab (55bdb5b)
- **editor:** Keep the code block language label always visible (ad15d46)
- **settings:** Show the version history folder and open it from settings (bdf6e83)
- **desktop:** Add mirror downloads and self-hosted update metadata (cf83c1d)
- **history:** Preview and diff saved versions before restoring them (33db69b)
- **ci:** Deploy the web edition to GitHub Pages on stable releases (f500f7e)

### 🩹 Bug Fixes

- Remove the extra blank line under changelog release headings (92daf8b)
- **editor:** Keep code block gutter out of the page stacking order (c222801)
- **history:** Clear the window controls when maximizing the version dialog (c745481)

### 📖 Documentation

- **readme:** Shorten the header entry labels to Online and Download (52a1ee3)


## v0.1.2

### 🚀 Features

- **settings:** Add four text-width modes (14497e2)
- **editor:** Add floating text width control (6138086)
- **desktop:** Check for updates automatically at startup (14c3211)
- **settings:** Add very narrow text width preset (e6773ff)


## v0.1.1

### 🚀 Features

- **desktop:** Add update check button to the About settings tab (a9165a1)
- **settings:** Add open-source repository link to the About tab (86fe6fd)

### 🩹 Bug Fixes

- Let Escape close modals when menus and editor are focused (ea48866)


## v0.1.0

### 🚀 Features

- Let the Windows installer choose Markdown file associations (1a351a3)
- Open a folder as the workspace when it is dropped on the window (15f56ae)
- Close the open folder from the toolbar, menu and palette (9ce31b4)
- List recent folders alongside recent files on the welcome view (65ce075)
- Add rename and close-side actions to the tab menu (0d51f22)
- Duplicate files from the tree and add a rename shortcut (200cc73)
- **web:** Offer to set NotaDown as the default Markdown app (29d78a2)
- **design:** Add Markdown file icon (7f0ac57)
- **desktop:** Use the Markdown file icon for file associations (d4b642b)
- **editor:** Edit block HTML as raw source and space out diagram blocks (a200729)
- **desktop:** Add in-app update checks with download and install (16c96ba)

### 🔥 Performance

- Load workspace folders lazily and scope file watching (2cdcab8)

### 🩹 Bug Fixes

- Lock text selection outside editable fields (46c9cba)
- Align appearance settings controls and shrink color-mode segmented bar (98f1a79)
- Keep Mod-/ for the source-mode toggle in the source editor (c3183fd)
- **desktop:** Register NotaDown in Windows default-app settings (fb5e8eb)
- **desktop:** Recreate the window when the title bar mode changes (4107a7f)
- Align release artifact names and download links (59518c8)
- Stop rewriting untouched documents on open (204364e)
- Keep the mermaid source panel hidden until editing (6ce80bb)
- Report unsupported file types consistently when opening links (4578a40)
- Keep earlier sections when regenerating the changelog (a05fb06)
- **editor:** Make the block handle menu work on HTML and atom blocks (5a1cb51)
- Anchor the changelog on the last stable tag (9c2bb41)

### ♻️ Refactoring

- Drop the open-folder button from the top bar (9151eab)

### 📖 Documentation

- Format the README project structure tables (b4343e5)

### 📦 Build

- Register Markdown associations and ship a deb (4818a8b)
- Inject the root version into the desktop package at packaging time (58adb84)
- Drop tracked versions from web and internal packages (506a4d0)
- Verify the release tag matches the root version before packaging (ebd9f87)
- Validate the release tag against the root version before building (6d8d664)
- Align the release tag check and document the release process (ed08d20)
- Generate the changelog from commits and publish it with the release (8f0e396)
- Add download links with gh-proxy mirrors to release notes (93b55d3)

### 🏡 Chores

- Release v0.1.0-alpha.1 (604f217)
- Release v0.1.0-alpha.2 (3882e44)


## v0.1.0-alpha.2

### 🚀 Features

- **design:** Add Markdown file icon (7f0ac57)
- **desktop:** Use the Markdown file icon for file associations (d4b642b)
- **editor:** Edit block HTML as raw source and space out diagram blocks (a200729)

### 🔥 Performance

- Load workspace folders lazily and scope file watching (2cdcab8)

### 🩹 Bug Fixes

- Align release artifact names and download links (59518c8)
- Stop rewriting untouched documents on open (204364e)
- Keep the mermaid source panel hidden until editing (6ce80bb)
- Report unsupported file types consistently when opening links (4578a40)
- Keep earlier sections when regenerating the changelog (a05fb06)


## v0.1.0-alpha.1

### 🚀 Features

- Open a folder as the workspace when it is dropped on the window (15f56ae)
- Close the open folder from the toolbar, menu and palette (9ce31b4)
- List recent folders alongside recent files on the welcome view (65ce075)
- Add rename and close-side actions to the tab menu (0d51f22)
- Duplicate files from the tree and add a rename shortcut (200cc73)
- **web:** Offer to set NotaDown as the default Markdown app (29d78a2)

### 🩹 Bug Fixes

- Align appearance settings controls and shrink color-mode segmented bar (98f1a79)
- Keep Mod-/ for the source-mode toggle in the source editor (c3183fd)
- **desktop:** Register NotaDown in Windows default-app settings (fb5e8eb)
- **desktop:** Recreate the window when the title bar mode changes (4107a7f)

### 📦 Build

- Inject the root version into the desktop package at packaging time (58adb84)
- Drop tracked versions from web and internal packages (506a4d0)
- Verify the release tag matches the root version before packaging (ebd9f87)
- Validate the release tag against the root version before building (6d8d664)
- Align the release tag check and document the release process (ed08d20)
- Generate the changelog from commits and publish it with the release (8f0e396)
- Add download links with gh-proxy mirrors to release notes (93b55d3)

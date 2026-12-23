# Lock in

An Android and iPhone SSH and SFTP client for people who run their own servers. Browse and edit files, run shells and watch load on any box you can reach over SSH, from a phone, tablet or foldable.

Built with Expo (prebuild workflow), React Native and a native SSH module: Kotlin with JSch on Android, Swift with libssh2 on iOS.

## What it does

- **Connect** with an SSH command or `user@host[:port]`. Keys on the server are used, no password. Recent servers can be pinned and renamed.
- **Files**: list and grid views, sort by name, size or date, hidden-file toggle, per-server bookmarks, search, upload from the phone, download or share to any app, rename, delete, details, a code editor with a symbol bar, and "open in terminal".
- **Terminal**: multiple shells, snippets, a key bar with esc, tab, ctrl, alt, arrows and common control keys, paste and copy output.
- **Monitor**: a live CPU and memory chart, CPU, memory, disk and network figures, server bandwidth test, processes with port preview and stop, and an SSH-tunneled remote screen (noVNC).
- **InstaBox**: link an API key to wake, pause, stop or restart machines, and wake-then-connect in one tap.
- **Status strip and Activity**: a quiet strip at the top shows the link LED, host, latency and what is happening. Tap it for session details, transfers and a log.

- **Looks**: Liquid Glass controls on iPhone (Apple's own on iOS 26, a blur-based match before that), five accents, five terminal color themes, light and dark.
- **Lock and connection**: Face ID or passcode lock, reconnect after a dropped link, keep the screen on.

The app does not check SSH host keys, on either platform. Only connect over networks you trust.

## iPhone

The IPA on the releases page is unsigned. Sign it with a sideloading tool such as AltStore, SideStore or Sideloadly. It needs iOS 15.1 or later. Downloads appear in the Files app under Lock in.

## Layout

The app adapts to the window size:

| Width | Navigation |
| --- | --- |
| under 600 dp (phones) | bottom bar, a floating glass bar on iPhone |
| 600 to 959 dp (large phones in landscape, small tablets, foldables) | side rail |
| 960 dp and up (tablets, desktop mode) | sidebar with session block |

Sheets become centered dialogs on wider screens. Content is capped at 1200 dp and grids reflow by width.

## Project structure

```
App.tsx                      app shell, adaptive navigation, keeps tabs mounted
src/
  theme/                     tokens (color, spacing, type, radius) and useTheme
  ui/                        primitives: Text, Button, Card, Input, Sheet, ListRow, Grid, Stat, Led…
  hooks/                     useLayout (size classes), useBackHandler, haptics
  store/useLockinStore.ts    zustand store: session, prefs, transfers, activity log
  services/                  sshClient (native bridge + telemetry), instaboxApi, format
  features/
    connect/                 Connect screen, InstaBox panel
    files/                   Files screen, editor sheet, file utils
    terminal/                Terminal screen
    monitor/                 Monitor screen, trace chart
    settings/                Settings screen
    status/                  Status strip, Activity sheet
    shell/                   Navigation (bottom bar, rail, sidebar), wordmark
modules/lockin-ssh/          Kotlin (JSch) and Swift (C core over libssh2) Expo module; index.web.ts is a browser mock
modules/lockin-glass/        Liquid Glass view for iOS
```

## Design

The interface follows one direction: exact, nocturnal, unhurried, like a server rack at night. Surfaces are graphite neutrals with hairline borders. The accent is amber unless the user picks another, and it appears on the primary action, the selection and the key figure. The Monitor chart and the terminal carry the visual weight. The square link LED in the status strip is the one recurring detail. Type is Inter with JetBrains Mono for paths, figures and code.

## Develop

```bash
npm install --legacy-peer-deps
npm run typecheck
npx expo export --platform web   # browser preview with the mock SSH module
npx expo prebuild --platform android
npx expo run:android
```

## Releases

`.github/workflows/android-release.yml` builds a signed release APK (arm64-v8a and armeabi-v7a). It signs with the `LOCKIN_KEYSTORE_*` repository secrets when present and falls back to a debug key otherwise.

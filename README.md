# Lock in

A fast, monochrome Android SSH/SFTP app built with React Native, TypeScript, and Expo (bare/prebuild workflow) for passwordless `instabox.sh` VPS sessions.

## Highlights

- **Passwordless `instabox.sh` Connect:** Single SSH Host URL input (`ssh root@instabox.sh`, Port 22) with recent hosts stored in `AsyncStorage` for 1-tap reconnect. No passwords, no `.pem` keys, no Docker features.
- **Monochrome + Liquid Glass + Dynamic Island:**
  - High-contrast Light Monochrome (`#F7F7F8` / `#FFFFFF` / `#141416`) and optional Dark Graphite (`#0E0E11` / `#17171B` / `#F5F5F7`).
  - Native Skia + Reanimated refracting glass buttons and floating bottom tab bar (`src/components/LiquidGlassButton.tsx`, `src/components/LiquidGlassBar.tsx`).
  - 4-state Dynamic Island (`idle`, `compact`, `split`, `expanded`) adapted for the **Samsung Galaxy A07** small top-center waterdrop selfie camera notch (`src/components/DynamicIsland.tsx`).
- **Native Android SSH/SFTP Module (`modules/lockin-ssh`):** Kotlin Expo Module backed by `com.github.mwiede:jsch:0.2.21` providing passwordless SSH, SFTP upload with live progress events, interactive PTY multi-tab shell, live telemetry exec, and SSH local port forwarding.
- **4 Clean Tabs:** Files (+ Send from Device & code editor), Terminal (multi-tab + touch accessory bar), Live & Apps (CPU/RAM/Disk/Net telemetry, running processes & open ports preview/kill, and SSH-tunneled X11/noVNC live screen stream), and Settings.

## Running & Building for Android

```bash
npm install --legacy-peer-deps
npm run typecheck
npx expo prebuild --platform android
npx expo run:android
```
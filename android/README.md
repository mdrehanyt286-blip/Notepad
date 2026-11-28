# REHANVIP AI — Android APK

A thin, signed WebView wrapper. It opens the REHANVIP AI web app and keeps working with
microphone, file uploads, notifications and back-button navigation.

> The APK does **not** contain the backend. The API must be reachable at the configured URL.
> Default: `http://127.0.0.1:8000` (same phone running `scripts/serve-24x7.sh`).
> If the server is unreachable, the app shows a setup screen where the URL can be changed —
> useful later for a cloud backend.

## Build

Requirements on the build device: Node 22+, `openjdk-21`, `aapt2`, `d8`, `apksigner`, `zip`,
and `android.jar` from Android SDK platform 35.

On Termux-like Android:

```bash
pkg install -y openjdk-21 aapt2 d8 apksigner zip
mkdir -p ~/.cache/rehanvip-android
cd ~/.cache/rehanvip-android
curl -L -o platform.zip https://dl.google.com/android/repository/platform-35_r02.zip
unzip -o -j platform.zip '*/android.jar' -d .
```

Then:

```bash
cd rehanvip
bash android/build.sh
# output: android/REHANVIP-AI.apk
```

For a cloud backend, bake the URL in at build time:

```bash
APP_URL=https://api.example.com ANDROID_JAR=/path/to/android.jar bash android/build.sh
bash scripts/install-apk.sh
```

## Install

```bash
bash scripts/install-apk.sh
```

This copies `REHANVIP-AI.apk` to `/sdcard/Download/` and opens Android's installer.
Allow **Install unknown apps** for the file manager/installer when prompted.

Package: `com.rehanvip.ai` · minSdk 21 · targetSdk 35 · signed with `android/rehanvip.jks`.
The keystore is created once and reused, so future builds are **updates**, not fresh installs.

## Files

- `AndroidManifest.xml` — permissions, cleartext localhost access, launcher activity.
- `src/com/rehanvip/ai/MainActivity.java` — WebView, file chooser, mic permission, offline bridge.
- `assets/offline.html` — friendly setup/retry screen.
- `tools/make-icon.mjs` — generates the crown icon PNG without external dependencies.
- `build.sh` — compile → dex → aapt2 → zip → apksigner.

#!/usr/bin/env bash
# Build (if needed) and hand the APK to Android's installer.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APK="$ROOT/android/REHANVIP-AI.apk"
SHARED="/sdcard/Download/REHANVIP-AI.apk"

if [ ! -f "$APK" ]; then
  ANDROID_JAR="${ANDROID_JAR:-$HOME/.cache/rehanvip-android/android.jar}" bash "$ROOT/android/build.sh"
fi

cp "$APK" "$SHARED"
chmod 644 "$SHARED" 2>/dev/null || true
echo "APK copied to $SHARED"
am start -a android.intent.action.VIEW \
  -d "file://$SHARED" \
  -t application/vnd.android.package-archive 2>&1 || true
echo "Agar install screen na khule to Downloads folder me REHANVIP-AI.apk ko tap karein."

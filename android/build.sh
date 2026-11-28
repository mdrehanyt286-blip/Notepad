#!/usr/bin/env bash
# Build the signed REHANVIP AI WebView APK without Gradle.
# Requires: openjdk-21 (javac/keytool), aapt2, d8, apksigner, zip.
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ANDROID_JAR="${ANDROID_JAR:-$HOME/.cache/rehanvip-android/android.jar}"
APP_URL="${APP_URL:-http://127.0.0.1:8000}"
OUT="$DIR/build"
APK="$DIR/REHANVIP-AI.apk"
KEYSTORE="$DIR/rehanvip.jks"
STORE_PASS="rehanvip"

if [ ! -f "$ANDROID_JAR" ]; then
  echo "Missing android.jar at $ANDROID_JAR" >&2
  echo "Download platform-35 from https://dl.google.com/android/repository/platform-35_r02.zip" >&2
  echo "Then: ANDROID_JAR=/path/to/android.jar bash $0" >&2
  exit 1
fi

rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex" "$OUT/gen" "$OUT/src/com/rehanvip/ai"

echo "[1/6] Generating launcher icon"
node "$DIR/tools/make-icon.mjs" >/dev/null

echo "[2/6] Compiling Java (default URL: $APP_URL)"
sed "s|http://127.0.0.1:8000|$APP_URL|" "$DIR/src/com/rehanvip/ai/MainActivity.java" \
  > "$OUT/src/com/rehanvip/ai/MainActivity.java"
javac -nowarn -source 8 -target 8 -bootclasspath "$ANDROID_JAR" -classpath "$ANDROID_JAR" \
  -d "$OUT/classes" "$OUT/src/com/rehanvip/ai/MainActivity.java" 2>/dev/null

echo "[3/6] Dexing"
d8 --lib "$ANDROID_JAR" --output "$OUT/dex" "$OUT/classes/com/rehanvip/ai/"*.class

echo "[4/6] Compiling and linking resources"
aapt2 compile --dir "$DIR/res" -o "$OUT/compiled.flata"
aapt2 link \
  -o "$OUT/unsigned.apk" \
  -I "$ANDROID_JAR" \
  --manifest "$DIR/AndroidManifest.xml" \
  -A "$DIR/assets" \
  --min-sdk-version 21 \
  --target-sdk-version 35 \
  --java "$OUT/gen" \
  "$OUT/compiled.flata"

echo "[5/6] Adding classes.dex"
cp "$OUT/dex/classes.dex" "$OUT/classes.dex"
(cd "$OUT" && zip -q unsigned.apk classes.dex)

echo "[6/6] Signing APK"
if [ ! -f "$KEYSTORE" ]; then
  keytool -genkeypair -storetype JKS -keystore "$KEYSTORE" \
    -alias rehanvip -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$STORE_PASS" -keypass "$STORE_PASS" \
    -dname "CN=REHANVIP AI, OU=REHAN, O=REHANVIP, L=IN, ST=IN, C=IN" >/dev/null 2>&1
fi

apksigner sign \
  --ks "$KEYSTORE" --ks-key-alias rehanvip \
  --ks-pass "pass:$STORE_PASS" --key-pass "pass:$STORE_PASS" \
  --out "$APK" "$OUT/unsigned.apk"

apksigner verify --print-certs "$APK" | sed -n '1,6p'
ls -lh "$APK"
echo "APK ready: $APK"

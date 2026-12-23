#!/usr/bin/env bash
# Builds the APK with the Ubuntu packages: aapt apksigner zipalign dalvik-exchange android-sdk-platform-23
# Usage: KEYSTORE=/path/to/key.jks KEYPASS=secret ./build.sh [output.apk]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$(realpath -m "${1:-$here/build/nandanam-rent.apk}")"
: "${KEYSTORE:?set KEYSTORE}" "${KEYPASS:?set KEYPASS}"
jar=/usr/lib/android-sdk/platforms/android-23/android.jar
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/classes" "$(dirname "$out")"
javac -nowarn --release 8 -classpath "$jar" -d "$tmp/classes" "$here"/android/src/in/nandanam/rent/*.java
dalvik-exchange --dex --min-sdk-version=24 --output="$tmp/classes.dex" "$tmp/classes"
aapt package -f -M "$here/android/AndroidManifest.xml" -S "$here/android/res" -A "$here/web" -I "$jar" -F "$tmp/app.apk"
(cd "$tmp" && aapt add app.apk classes.dex >/dev/null)
zipalign -f -p 4 "$tmp/app.apk" "$tmp/aligned.apk"
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYPASS --out "$out" "$tmp/aligned.apk"
apksigner verify "$out"
echo "Built $out"

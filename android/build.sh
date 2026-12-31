#!/bin/sh
# Builds release/LedgerSheet.apk. Run after desktop/build.py, which creates release/web.zip.
# Needs: aapt apksigner zipalign android-sdk-platform-23 dalvik-exchange and a JDK.
set -e
cd "$(dirname "$0")/.."
: "${KEYSTORE:?set KEYSTORE to the signing key file}"
: "${KEYSTORE_PASSWORD:?set KEYSTORE_PASSWORD}"
export KEYSTORE_PASSWORD
NUMBER="${BUILD_NUMBER:-1}"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
W=release/android
rm -rf $W && mkdir -p $W/obj $W/assets $W/res/mipmap-xxxhdpi
cp release/web.zip android/bridge.js $W/assets/
printf '%s' "$GITHUB_REPOSITORY" > $W/assets/repo.txt
printf '%s' "$NUMBER" > $W/assets/version.txt
cp public/pwa-192x192.png $W/res/mipmap-xxxhdpi/ic_launcher.png
sed "s/android:versionCode=\"1\"/android:versionCode=\"$NUMBER\"/; s/android:versionName=\"1.0\"/android:versionName=\"1.$NUMBER\"/" android/AndroidManifest.xml > $W/AndroidManifest.xml
javac -nowarn -source 8 -target 8 -bootclasspath $JAR -d $W/obj android/src/ug/ledgersheet/app/MainActivity.java
dalvik-exchange --dex --output=$W/classes.dex $W/obj
aapt package -f -M $W/AndroidManifest.xml -S $W/res -A $W/assets -I $JAR -0 arsc -0 zip -F $W/unaligned.apk
(cd $W && aapt add unaligned.apk classes.dex >/dev/null)
zipalign -p -f 4 $W/unaligned.apk $W/aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-pass env:KEYSTORE_PASSWORD --out release/LedgerSheet.apk $W/aligned.apk

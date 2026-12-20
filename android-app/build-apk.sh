#!/usr/bin/env bash
# Compila o APK no Linux. Requisitos: Node 18+, JDK 17 e Android SDK (ANDROID_HOME).
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Instale o Node.js 18+"; exit 1; }
java -version 2>&1 | grep -q 'version "1[7-9]\|version "2' || { echo "Instale o JDK 17: sudo apt install openjdk-17-jdk"; exit 1; }
[ -n "$ANDROID_HOME$ANDROID_SDK_ROOT" ] || { echo "Defina ANDROID_HOME (Android SDK). Veja LEIA-ME-APK.md"; exit 1; }
echo "sdk.dir=${ANDROID_HOME:-$ANDROID_SDK_ROOT}" > android/local.properties
npm install --no-audit --no-fund
node scripts/prepare-www.mjs
npx cap sync android
(cd android && chmod +x gradlew && ./gradlew assembleDebug)
mkdir -p ../apk && cp android/app/build/outputs/apk/debug/app-debug.apk ../apk/pro-palco.apk
echo; echo "APK pronto: $(cd .. && pwd)/apk/pro-palco.apk"

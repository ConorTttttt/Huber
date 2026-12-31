#!/usr/bin/env bash
# Install an APK on the one connected phone or emulator, run every check and print the report.
set -euo pipefail
apk=${1:?usage: run-android.sh path/to/app.apk}
app=org.huber.diagnostics
adb install -r "$apk"
adb shell am force-stop $app
# "am start -W" reports the launch time that the system measured.
adb shell am start -W -n $app/.MainActivity
for _ in $(seq 60); do
  # Read this process only. Clearing the log instead fails on some systems.
  pid=$(adb shell pidof -s $app | tr -d '\r' || true)
  report=$([ -z "$pid" ] || adb logcat -d -v raw --pid="$pid" -s HuberDiag:I)
  if grep -q '^RESULT' <<<"$report"; then
    echo "$report"
    grep -q '^RESULT PASS' <<<"$report"
    exit
  fi
  sleep 1
done
echo "no result after 60 s" >&2
adb logcat -d -s AndroidRuntime:E HuberDiag:I >&2
exit 1

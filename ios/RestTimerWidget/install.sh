#!/bin/bash
# Copies the rest-timer lock-screen code into the RestTimerWidget target that Xcode created
# (File → New → Target → Widget Extension, named RestTimerWidget). Run from the gym-app folder:
#   bash ios/RestTimerWidget/install.sh
# Best run with Xcode closed. Safe to run again after a git pull. Xcode's own sample files are emptied, so whichever way
# Xcode set up the folder, only Setmodo's code is built.
set -e
src="$(cd "$(dirname "$0")" && pwd)"
dest="$src/../App/RestTimerWidget"
if [ ! -d "$dest" ]; then
  echo "No ios/App/RestTimerWidget folder yet. In Xcode, add the Widget Extension target named RestTimerWidget first."
  exit 1
fi
for f in "$dest"/*.swift; do
  [ -e "$f" ] || continue
  name="$(basename "$f")"
  if [ ! -e "$src/$name" ]; then
    printf '// Not used: Setmodo only shows the rest timer (see RestTimerWidgetLiveActivity.swift).\n' > "$f"
  fi
done
cp "$src/RestTimerWidgetBundle.swift" "$src/RestTimerWidgetLiveActivity.swift" "$dest/"

# Xcode gives a new target its own newest iOS as the minimum (27.2 in Dec 2026), and then the
# lock-screen part silently doesn't install on iPhones with an older iOS. Set it to 16.2, the
# first iOS with Live Activities. The App target (15.0) is left alone: only minimums of 17 and
# above are changed, and only the widget target has one.
proj="$src/../App/App.xcodeproj/project.pbxproj"
if [ -f "$proj" ]; then
  fixed=$(grep -cE 'IPHONEOS_DEPLOYMENT_TARGET = (1[7-9]|[2-9][0-9])(\.[0-9]+)*;' "$proj" || true)
  if [ "$fixed" -gt 0 ]; then
    perl -i -pe 's/(IPHONEOS_DEPLOYMENT_TARGET = )(?:1[7-9]|[2-9]\d)(?:\.\d+)*;/${1}16.2;/' "$proj"
    echo "Set the lock-screen part's minimum iOS to 16.2 ($fixed setting(s) changed). If Xcode is open, quit it (Cmd-Q) and reopen it so it picks this up."
  fi
fi
echo "Done: the rest timer code is in ios/App/RestTimerWidget. Back in Xcode, build the App scheme."
echo "Minimum iOS versions now (want 15.0 and 16.2 only):"
[ -f "$proj" ] && grep IPHONEOS_DEPLOYMENT_TARGET "$proj" | sort | uniq -c

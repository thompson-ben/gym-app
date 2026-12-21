#!/bin/bash
# Copies the rest-timer lock-screen code into the RestTimerWidget target that Xcode created
# (File → New → Target → Widget Extension, named RestTimerWidget). Run from the gym-app folder:
#   bash ios/RestTimerWidget/install.sh
# Safe to run again after a git pull. Xcode's own sample files are emptied, so whichever way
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
echo "Done: the rest timer code is in ios/App/RestTimerWidget. Back in Xcode, build the App scheme."

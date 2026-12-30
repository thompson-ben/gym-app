# iOS 1.4 release: rest timer on the lock screen

**What's new for members:** while you rest between sets, the countdown sits on the lock screen and, on iPhone 14 Pro and newer, in the Dynamic Island. It shows the time left, a progress bar and the next set ("Bench Press · set 3"). iOS counts down by itself, so it works with the phone locked and no signal. When the rest ends it switches to "Rest over · Next set 💪" (the usual rest-over alert still sounds), and it disappears when the rest is stopped or the workout is finished.

**How it's built:**
- The site (PR merged first) starts, moves and ends it: `src/lib/native-rest-activity.ts`, called from the logger. App builds before 1.4 ignore it.
- The app: the `RestActivity` plugin in `ios/App/App/SceneDelegate.swift`, plus `NSSupportsLiveActivities` in `Info.plist` (already in the repo).
- **Also in 1.4: the App Store rating prompt.** The `AppReview` plugin (same file) shows Apple's own rating sheet. The site asks for it a moment after a finished workout, from the 5th one, then again only after 30 more workouts and 120 days (`src/lib/native-review.ts`). iOS decides whether it appears (at most 3 times a year). When you run the app from Xcode it always appears, but tapping Submit does nothing; in TestFlight it never appears. To test it, finish 5 workouts on a test account. No extra Xcode setup: StoreKit is built into iOS.
- The lock-screen design: a **Widget Extension** target called `RestTimerWidget`. Its code is kept in `ios/RestTimerWidget/` and copied into the target by `ios/RestTimerWidget/install.sh`.

## Steps on the Mac (about 15 minutes)

1. **Get the code.** In Terminal, in the gym-app folder:
   ```bash
   git stash
   git pull
   git stash pop
   npm ci
   npx cap sync ios
   npx cap open ios
   ```
   If `git stash pop` reports a conflict in `Info.plist`, keep the repo's copy and send Claude the output.

2. **Add the lock-screen target** (in Xcode):
   1. **File → New → Target…**
   2. Choose **iOS**, then **Widget Extension**, then **Next**.
   3. Product Name: **`RestTimerWidget`** (exactly this).
   4. **Tick** "Include Live Activity". **Untick** "Include Control" and "Include Configuration App Intent" (whichever appear).
   5. **Finish**. If it asks "Activate RestTimerWidget scheme?", choose **Don't Activate** (or Cancel).

3. **Put Setmodo's code in it.** Back in Terminal, in the gym-app folder:
   ```bash
   bash ios/RestTimerWidget/install.sh
   ```
   It should say "Done". (It replaces Xcode's sample widget with the rest timer.)

4. **Three settings in Xcode:**
   1. Click the blue **App** project at the top left, then the **RestTimerWidget** target → **General** → **Minimum Deployments**: set **iOS 16.2**.
   2. **Signing & Capabilities** for RestTimerWidget: choose your **Team** (the same as the App target).
   3. Select the **App** target → **Build Phases** → open **Link Binary With Libraries** → **+** → search **ActivityKit** → **Add**, then change its Status from **Required** to **Optional**. (This keeps the app opening on iPhones still on iOS 15.)

5. **Try it on your iPhone** (plug it in, choose it as the device, ▶ Run the **App** scheme):
   1. Start a workout, tick a set so the rest timer starts.
   2. Lock the phone: the countdown should be on the lock screen and tick down.
   3. Unlock, tap **+15 s**: the lock screen time should jump. Tap **Stop**: it should disappear.
   4. If nothing shows: iPhone **Settings → Setmodo → Live Activities** must be on.

6. **Release:** in the **App** target → General, set **Version 1.4** and raise the **Build** number. **⇧⌘K**, then device **Any iOS Device (arm64)** → **Product → Archive** → **Distribute App → App Store Connect → Upload**.

7. **App Store Connect:** create version **1.4** → What's New:
   *"Your rest timer, on your lock screen. Between sets, the countdown and your next set now show on the lock screen and in the Dynamic Island, so you don't need to open the app."* → add the build → **Submit**.

If any step shows an error, take a screenshot of it and send it to Claude.

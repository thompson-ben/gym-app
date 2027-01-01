# iOS 1.4 release: rest timer on the lock screen

**Status:** live on the App Store since 1 Jan 2027 (submitted 31 Dec 2026, after the lock-screen timer was tested on Ben’s iPhone).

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

3. **Put Setmodo's code in it.** Quit Xcode (⌘Q), then in Terminal, in the gym-app folder:
   ```bash
   bash ios/RestTimerWidget/install.sh
   npx cap open ios
   ```
   It should say "Done" and list the minimum iOS versions: **15.0** and **16.2** only. (It replaces Xcode's sample widget with the rest timer, and sets the lock-screen part's minimum iOS to 16.2. Xcode sets it to its own newest iOS, 27.2 in Dec 2026, and then the timer silently doesn't appear on iPhones with an older iOS. That is what went wrong on the first try of 1.4.)

4. **Two settings in Xcode** (Xcode names the target **RestTimerWidgetExtension** in the TARGETS list; that is the one to pick, not "App"):
   1. **Signing & Capabilities** for RestTimerWidgetExtension: choose your **Team** (the same as the App target).
   2. Select the **App** target → **Build Phases** → open **Link Binary With Libraries** → **+** → search **ActivityKit** → **Add**, then change its Status from **Required** to **Optional**. (This keeps the app opening on iPhones still on iOS 15.)

5. **Try it on your iPhone** (plug it in, choose it as the device, ▶ Run the **App** scheme):
   1. Start a workout, tick a set so the rest timer starts.
   2. Lock the phone: the countdown should be on the lock screen and tick down.
   3. Unlock, tap **+15 s**: the lock screen time should jump. Tap **Stop**: it should disappear.
   4. The first time, iOS asks **"Allow Live Activities from Setmodo?"** under the timer on the lock screen: tap **Allow**.
   5. If nothing shows, see **If the timer doesn't show** below.

6. **Release:** in the **App** target → General, set **Version 1.4** and raise the **Build** number. **⇧⌘K**, then device **Any iOS Device (arm64)** → **Product → Archive** → **Distribute App → App Store Connect → Upload**.

7. **App Store Connect:** create version **1.4** → What's New:
   *"Your rest timer, on your lock screen. Between sets, the countdown and your next set now show on the lock screen and in the Dynamic Island, so you don't need to open the app."* → add the build → **Submit**.

   If the **Build** section says "Upload your builds using one of several tools", the upload is still processing (10–60 minutes; Apple emails when it's done, and the TestFlight tab shows its status). Refresh, then **Add Build**. The export-compliance note can be ignored: `ITSAppUsesNonExemptEncryption` is false in Info.plist; if asked, answer "None of the algorithms mentioned above".

## If the timer doesn't show

Check in this order:
1. iPhone **Settings → Setmodo → Live Activities** is on, and iOS is 16.2 or newer (**Settings → General → About**).
2. The scheme at the top of Xcode says **App**. Delete Setmodo from the iPhone, **⇧⌘K**, then ▶ again.
3. In Terminal, in the gym-app folder (reads only):
   ```bash
   P=ios/App/App.xcodeproj/project.pbxproj
   echo "1 Live Activities allowed: $(grep -c NSSupportsLiveActivities ios/App/App/Info.plist)   (want 1)"
   echo "2 Lock-screen part inside the app: $(grep -c '\.appex' $P)   (want 1 or more)"
   echo "3 ActivityKit linked: $(grep -c 'ActivityKit.framework' $P)   (want 1 or more)"
   echo "4 Setmodo timer code in place: $(grep -l 'struct RestTimerAttributes' ios/App/RestTimerWidget/*.swift | wc -l)   (want 1)"
   echo "5 Minimum iOS versions (want 15.0 and 16.2, no 27.2):"; grep IPHONEOS_DEPLOYMENT_TARGET $P | sort | uniq -c
   ```
   If line 5 shows anything above 16.2, quit Xcode and run `bash ios/RestTimerWidget/install.sh` again.

**"Couldn't sign in just now (0)"** in a fresh Xcode build means the sign-in request got no answer (the phone's connection), not a wrong password or a build problem. Force-quit the app, check Wi-Fi or mobile data, and try again.

If any step shows an error, take a screenshot of it and send it to Claude.

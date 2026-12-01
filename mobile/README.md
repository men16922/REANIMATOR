# REANIMATOR mobile shell (Android / iOS WebView)

A [Capacitor](https://capacitorjs.com) 9 wrapper around the web build in `../dist`. The game code is the same as the
browser version; phones get the on-screen touch pad from `src/ui/touch.ts` (twin-stick: left stick runs, up jumps,
down drops; right stick aims and fires past half deflection; JUMP and DASH always, USE/CTR/SCAN only when they apply;
weapons and LIGHT are tapped on the HUD; pause on the left). On a phone the stage fills the landscape screen
(aspect 16:10 to 2.2:1) and renders at 1x pixel density.

Both shells are locked to landscape:

- Android: `android:screenOrientation="sensorLandscape"` in `android/app/src/main/AndroidManifest.xml`; `MainActivity.java`
  hides the system bars (immersive) and keeps the screen on; the theme fills the camera cutout with black.
- iOS: `UISupportedInterfaceOrientations` lists only LandscapeLeft/Right (iPhone and iPad), status bar hidden,
  `UIRequiresFullScreen`.

In a phone browser (no app), the game asks for fullscreen + landscape on Play (Android Chrome allows it, iOS Safari does
not) and shows a "Rotate your device" screen in portrait; rotating to portrait mid-run pauses the game.

## Build

```bash
make build                    # from the repo root: builds ../dist
cd mobile && npm install
npx cap sync                  # copies ../dist into android/ and ios/
```

Android debug APK (needs an Android SDK with API 37 and JDK 21):

```bash
cd android
echo "sdk.dir=/path/to/android-sdk" > local.properties
JAVA_HOME=/path/to/jdk21 ./gradlew assembleDebug
# app/build/outputs/apk/debug/app-debug.apk  ->  adb install -r app-debug.apk
```

iOS: open `ios/App/App.xcodeproj` in Xcode 27 or newer (Swift Package Manager, no CocoaPods), pick a team and run.
Distribution needs an Apple Developer account.

## Verification record (2026-12-01, AI agent, not a human)

- Android: debug APK built here (Capacitor 9.0.0, compile/target SDK 37). Installed on an API 36 arm64 emulator
  (Pixel 6 profile, `-no-audio`, software GPU). The app opened in landscape (`ROTATION_90`), loaded the title, started
  a run, and a left-stick drag sent through `adb shell input motionevent` moved the player and advanced the tutorial.
  Screenshots: `docs/evidence/mobile/`.
- iOS: project generated only. Not built (no Xcode on this machine): **unverified**.
- Not checked: a physical phone, feel of the controls, performance on real hardware, store submission.

# Home automation Android app

Based on [google-home-api-sample-app-android](https://github.com/google-home/google-home-api-sample-app-android) `main` @ `0a5ba32` (release 1.12.0, Apache 2.0, see `LICENSE`). Our code lives in `app/src/main/java/com/yaronsha/homeauto/`. The JSON model (`../model`) and the examples (`../schema/examples`) are compiled in through `sourceSets` in `app/build.gradle.kts`, so they aren't copied.

## What's ours

- `AutomationTranslator.kt`: `AutomationSpec` → `DraftAutomation`. It covers the time starter (cron when weekdays are given), Matter `WindowCovering` lift (inverted: 100 → `upOrOpen`, 0 → `downOrClose`, else `goToLiftPercentage((100-p)*100)`) and `delayFor`.
- `CreateFromJson.kt`: parse, translate, `structure.createAutomation()`. It adds the "MINI-RBS from JSON" button on the Automations tab, which binds the example to the device named `MINI-RBS` and adds ` [app]` to the name, because names must be unique per structure.
- Gradle: `kotlinx-serialization` plugin + `kotlinx-serialization-json`.

## Setup

1. Use JDK 17: `export JAVA_HOME=/opt/homebrew/opt/openjdk@17`.
2. Get the Home APIs SDK. It is not on public Maven. Download the zip from https://developers.home.google.com/apis/android/sdk while signed in, then unzip it into `~/.m2/repository`.
3. In Google Cloud, create an Android OAuth client (`com.example.googlehomeapisampleapp` + debug SHA-1) and a Web client, both in the same project. Put the consent screen in Testing with your account as a test user.
4. Create `local.properties`:
   ```
   sdk.dir=/Users/<you>/Library/Android/sdk
   WEB_CLIENT_ID_DEV=<web client id>.apps.googleusercontent.com
   ```
5. Run `./gradlew installDebug`.

## CI

`.github/workflows/google-home-automation-ci.yml` runs unit tests and builds a debug APK on PRs and pushes to `main` that touch `google-home-automation/`, and on demand (Actions, "Run workflow"). The repo is public, so the SDK (a release asset) and the APK (the artifact, since it holds the OpenAI key) are encrypted with `HOMEAUTO_CI_PASSPHRASE`. Download `homeauto-debug-apk` from the run, then:

```
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -in homeauto-debug.apk.enc -out homeauto-debug.apk
adb install -r homeauto-debug.apk
```

Secrets: `HOMEAUTO_CI_PASSPHRASE`, `HOMEAUTO_DEBUG_KEYSTORE_B64` (base64 of `~/.android/debug.keystore`, SHA-1 must match the Android OAuth client), `HOMEAUTO_OPENAI_API_KEY`, `HOMEAUTO_WEB_CLIENT_ID_DEV`. SDK release: tag `homeauto-sdk-17.12.0`, asset `home-apis-sdk.zip.enc` (a zip whose root goes into `~/.m2/repository`). Bumping the SDK means a new release and a new `SDK_TAG`.

## Known

- `goToLiftPercentage` actions come back with a `BlockedAction` **warning** (Google Home's script editor shows the same thing). The automation is still `isValid`.
- Android 16 shows a 16 KB page-size warning dialog for debug builds, because of the SDK's native libraries. It's harmless.

## Shutters screen

The app opens on the **Shutters** tab (`ui/`). It's a form-first flow. The sample app's automation editor, the JSON test button, and the sample menus are gone.

- **List** (`ScheduleList`): one card per automation, with days, `start → end · start% → end% · 100% at …` and a ramp sparkline. Tap a card to view it, or long-press to duplicate it.
- **Detail** (`ScheduleDetail`): every step with its time and %, an On/Off switch (`automation.update { isActive }`), and Edit, Duplicate and Delete (with a confirm dialog).
- **Form** (`ScheduleForm`): days, shutter (only shown when there's more than one), start/end time pickers, start/end %, ramp (Gradual or Even), and a live step preview. The interval is fixed at 5 minutes, and the final step is always 100% five minutes after the end time. Names are generated automatically until you edit them, and must be unique. In edit mode, changed fields are amber. Saving uses `automation.update { automationGraph = … }`, so the id stays the same. It falls back to delete + create.
- **Voice** (mic button, Hebrew by default, toggle to EN): speech → `FormFiller` → OpenAI `gpt-6-luna` returns a `FormPatch` (only the fields you mentioned). Those fields are highlighted. Nothing is created until you press Save.

Model: `model/.../ShutterSchedule.kt` (`steps()`, `toSpec()`, `fromSpec()`). The ease-in ramp is `0.54·t + 0.46·t²`, which reproduces the hand-made 7, 12, 18, 25, 34, 44, 55 routine. Each automation's spec JSON is stored in its custom app data (key `spec`) and cached in prefs (`SpecStore`).

Add to `local.properties` (dev only, the key ends up in the APK):
```
OPENAI_API_KEY=sk-...
# optional, default gpt-6-luna
OPENAI_MODEL=gpt-6-luna
```
Logs: `adb logcat -s HomeAuto`.

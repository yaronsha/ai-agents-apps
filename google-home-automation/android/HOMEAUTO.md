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

## Known

- `goToLiftPercentage` actions come back with a `BlockedAction` **warning** (Google Home's script editor shows the same thing). The automation is still `isValid`.
- Android 16 shows a 16 KB page-size warning dialog for debug builds, because of the SDK's native libraries. It's harmless.

## Text → automation (LLM)

The Automations tab has a "Describe an automation" field. The flow is in `llm/`:

1. `TextToAutomation` reads WindowCovering devices, room names and existing automation names from the structure.
2. `LlmPrompt.schemaFor` loads `automation.schema.json` (asset symlink) and swaps `$defs.DeviceId` for an enum of the real device ids.
3. `OpenAiClient` calls the Responses API (`gpt-6-luna`, reasoning effort `low`) with a strict `json_schema`. `toStrict` makes optional fields nullable and drops keywords strict mode rejects; `AutomationSpec` still enforces them after parsing.
4. Parse, translate, `createAutomation`. Any error (bad JSON, unknown device, duplicate name) goes back to the LLM once.

Add to `local.properties` (dev only, the key ends up in the APK):
```
OPENAI_API_KEY=sk-...
# optional, default gpt-6-luna
OPENAI_MODEL=gpt-6-luna
```
Logs: `adb logcat -s HomeAuto`.

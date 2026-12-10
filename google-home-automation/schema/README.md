# Automation JSON schema (v1)

The LLM emits one `AutomationSpec` JSON per automation. The Kotlin translator turns it into Home APIs DSL and calls `structure.createAutomation()`.

- Schema: [`automation.schema.json`](automation.schema.json) (JSON Schema 2020-12)
- Kotlin model: [`../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt`](../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt) (kotlinx.serialization, `"type"` discriminator)
- Example: [`examples/gradual-open-mini-rbs.json`](examples/gradual-open-mini-rbs.json) is the script-editor YAML for gradually opening MINI-RBS.

Run the model tests with `cd ../model && gradle test`.

## Design choices

| Choice | Why |
|---|---|
| One automation per document (no `automations: []`) | `createAutomation()` creates one automation. If a YAML script has N, it becomes N specs. |
| Devices are referenced by `HomeDevice.id`, not by name | Before calling the LLM, replace `$defs.DeviceId` with `{"enum": [...ids]}` from Discovery. The LLM then can't make up device ids. Send `{id, name, room, deviceTypes, traits}` in the prompt so it can resolve names. |
| `devices: []` on commands, like the YAML | The translator emits `parallel {}` when a command has more than one device. |
| Durations are ISO-8601 (`PT5M`), not `5min` | They go straight into `java.time.Duration.parse()` and are easy to check with a regex. |
| State uses user units (`openPercent`, `brightnessPercent`, `celsius`) | The LLM thinks in percent. The translator converts to Matter units (lift 100ths inverted, level 0–254, temperature ×100). |
| Discriminated unions use `anyOf` + `type: const` | This works with OpenAI and Anthropic structured-output subsets and with standard validators. |
| `ignoreUnknownKeys = false` | Extra fields from the LLM fail loudly, so they can be fed back to it for a retry. |

## JSON to DSL mapping

| JSON | Home APIs DSL |
|---|---|
| `starters` (1) / (>1) | `starter<_>(…)` / `select { … }` |
| `time.schedule` with no weekdays | `starter<_>(structure, Time.ScheduledTimeEvent) { parameter(Time.ScheduledTimeEvent.clockTime(LocalTime)) }` |
| `time.schedule` + `weekdays` | `starter<_>(structure, event = Time.RecurringClockTimeScheduledEvent) { parameter(…cronExpression("0 M H ? * DOW *")) }`. Quartz DOW: SUN=1 … SAT=7 |
| `time.solar` (± weekdays) | `Time.ScheduledTimeEvent.solarTime(SolarTimeStruct(SolarTimeType.Sunrise, offset))` / `Time.RecurringSolarTimeScheduledEvent` with `solarTime` + `cronExpression("? * DOW *")` |
| `device.state` starter | `val s = starter<_>(device, DeviceType, Trait)` + `condition { expression = s.attr <op> v; forDuration(…) }` |
| `manual` | `manualStarter()` (inside `select`) |
| `conditions[]` | one `condition { expression = c1 and c2 … }` |
| `device.state` condition | `stateReader<_>(device, DeviceType, Trait)` + expression |
| `time.between` | `stateReader<_>(structure, Structure, Time)` → `time.currentTime.between(a, b)` (`sunriseTime`/`sunsetTime` for solar) |
| `and` / `or` / `not` | `and` / `or` / `not` operators |
| `suppressFor` | `suppressFor(Duration)` right after the starters |
| `actions[]` | `sequential { … }` |
| `parallel` | `parallel { … }` |
| `time.delay` | `delayFor(Duration)` |
| `device.command.OnOff` / `Toggle` | `OnOff.on()` / `off()` / `toggle()` |
| `device.command.Brightness` | `LevelControl.moveToLevelWithOnOff(level)` |
| `device.command.ColorTemperature` | `ColorControl.moveToColorTemperature(mireds)` |
| `device.command.OpenClose` | 100 → `WindowCovering.upOrOpen()`, 0 → `downOrClose()`, else `goToLiftPercentage((100-p)*100)` |
| `device.command.StopMotion` | `WindowCovering.stopMotion()` |
| `home.notification` | `action(structure) { command(Notification.sendNotifications(title) { body = … }) }` |
| `assistant.broadcast` | `AssistantBroadcast.broadcast(msg)` on the structure or on the speakers |

### The example in DSL (what the translator should produce)

```kotlin
structure.createAutomation(automation {
  name = spec.metadata.name
  description = spec.metadata.description ?: ""
  isActive = true
  sequential {
    starter<_>(structure, event = Time.RecurringClockTimeScheduledEvent) {
      parameter(Time.RecurringClockTimeScheduledEvent.cronExpression("0 0 8 ? * 1,2,3,5 *"))
    }
    action(blind, WindowCoveringDevice) { command(WindowCovering.goToLiftPercentage(9300u)) } // 7% open
    delayFor(Duration.ofMinutes(5))
    action(blind, WindowCoveringDevice) { command(WindowCovering.goToLiftPercentage(8800u)) } // 12%
    // … 18, 25, 34, 44, 55 …
    delayFor(Duration.ofMinutes(5))
    action(blind, WindowCoveringDevice) { command(WindowCovering.upOrOpen()) }               // 100%
  }
})
```

## Script-editor YAML features the Home APIs can't express (or that v1 leaves out)

| YAML feature | Status |
|---|---|
| Automations created in the script editor or the GHA app | Not visible to the app at all. Only automations created through the Home APIs are listed. |
| Several `automations:` in one script | Split into separate automations. Deleting and recreating has to treat them as a group. |
| `assistant.event.OkGoogle` (custom voice phrase starter) | I found no Home APIs equivalent. Use `manual` and trigger it from the app. |
| `assistant.command.OkGoogle` (free-form "Hey Google…" action) | I found no equivalent. Only typed trait commands, broadcast and notification are available. |
| Google cloud traits (`OpenClose`, `Brightness`, `ColorSetting`, `Modes`, `Toggles`, `StartStop`…) | Home APIs expose Matter traits. A cloud-to-cloud device like MINI-RBS works only if Discovery reports it as `WindowCoveringDevice` with the `WindowCovering` trait. Check that on the real device. |
| `openPercent` semantics | Matter lift is inverted (0 = open). The translator flips it. Verify on MINI-RBS that 7% really comes out slightly open. |
| `time.schedule` with `weekdays` | Supported through the recurring cron starter. Needs a street address on the structure, or `isValid == false` with `MissingStructureAddressSetup`. |
| Weekday / date conditions (`time.between` with `weekdays`) | Left out of v1. The DSL has `time.currentDate`, but I haven't confirmed a day-of-week expression. Put weekdays on the starter instead. |
| `home.state.HomePresence` starter/condition | Left out of v1. Add it only after Discovery shows an `AreaPresenceState` trait on the structure. |
| Scenes, media, thermostat modes, `device.command.*` beyond the list above | Left out of v1. Adding one means a new `type` in the schema, a sealed subclass, and a translator branch. |
| YAML `for:` on state starters | Supported as `condition.forDuration`. |
| `suppressFor` | Supported. |

Sources: [DSL basic](https://developers.home.google.com/apis/android/automation/dsl/basic), [DSL complex](https://developers.home.google.com/apis/android/automation/dsl/complex), [Recurring starters](https://developers.home.google.com/apis/android/automation/dsl/recurring-starters), [Examples](https://developers.home.google.com/apis/android/automation/examples).

# Automation JSON schema (v1)

Scope: at a clock time (optionally on given weekdays), set window coverings to an open percentage, with waits between steps. Nothing else.

- Schema: [`automation.schema.json`](automation.schema.json) (JSON Schema 2020-12)
- Kotlin model: [`../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt`](../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt) (kotlinx.serialization)
- Example: [`examples/gradual-open-mini-rbs.json`](examples/gradual-open-mini-rbs.json) (the MINI-RBS gradual-open YAML)

Tests: `cd ../model && gradle test`

## JSON -> Home APIs DSL

| JSON | DSL |
|---|---|
| `starter` without `weekdays` | `starter<_>(structure, Time.ScheduledTimeEvent) { parameter(Time.ScheduledTimeEvent.clockTime(LocalTime)) }` |
| `starter` with `weekdays` | `starter<_>(structure, event = Time.RecurringClockTimeScheduledEvent) { parameter(…cronExpression("0 M H ? * DOW *")) }`, Quartz DOW SUN=1 … SAT=7 |
| `actions[]` | `sequential { … }` |
| `device.command.OpenClose` | 100 -> `WindowCovering.upOrOpen()`, 0 -> `downOrClose()`, else `goToLiftPercentage((100-p)*100)`; several devices -> `parallel { }` |
| `time.delay` | `delayFor(Duration.parse(for))` |

## Notes

- Devices are referenced by `HomeDevice.id`. Before calling the LLM, replace `$defs.DeviceId` with `{"enum": [...]}` of window-covering ids from Discovery.
- Time starters need a street address on the structure, otherwise `isValid == false` (`MissingStructureAddressSetup`).
- Matter lift is inverted (0 = fully open). `goToLiftPercentage`'s exact Kotlin signature, and whether MINI-RBS shows up as `WindowCoveringDevice`, still need checking on the real device.
- Only automations created via the Home APIs are visible to the app; script-editor ones aren't.

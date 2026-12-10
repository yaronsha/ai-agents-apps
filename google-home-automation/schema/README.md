# Automation JSON schema (v1)

Scope: at a clock time (optionally on given weekdays), set window coverings to an open percentage, with waits between steps. Nothing else.

- Schema: [`automation.schema.json`](automation.schema.json) (JSON Schema 2020-12)
- Kotlin model: [`../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt`](../model/src/main/kotlin/com/yaronsha/homeauto/model/AutomationSpec.kt) (kotlinx.serialization)
- Example: [`examples/gradual-open-mini-rbs.json`](examples/gradual-open-mini-rbs.json) (the MINI-RBS gradual-open YAML)

Tests: `cd ../model && gradle test`

## JSON -> Home APIs DSL

| JSON | DSL |
|---|---|
| whole spec | `automation { name; description; isActive = true; sequential { <starter>; <actions…> } }` |
| `starter`, `cronOrNull() == null` (no/empty/all weekdays) | `starter<_>(structure, Time.ScheduledTimeEvent) { parameter(Time.ScheduledTimeEvent.clockTime(localTime)) }` |
| `starter` with weekdays | `starter<_>(structure, event = Time.RecurringClockTimeScheduledEvent) { parameter(…cronExpression("0 0 8 ? * SUN,MON,TUE,THU *")) }` |
| `device.command.OpenClose`, device has Google `OpenClose` (typical for cloud-to-cloud blinds) | `OpenClose.goToOpenPercentage(openPercent)`: 0 = closed, no inversion |
| `device.command.OpenClose`, device has Matter `WindowCovering` | 100 -> `upOrOpen()`, 0 -> `downOrClose()`, else `goToLiftPercentage(((100-p)*100).toUShort())` (0 = open; needs PositionAwareLift feature) |
| several `devices` | `parallel { … }` |
| `time.delay` | `delayFor(duration)` |

After `createAutomation`, check `automation.isValid` / `validationIssues` and show them in the UI.

## Notes

- Devices are referenced by `HomeDevice.id`. Before calling the LLM, replace `$defs.DeviceId` with `{"enum": [...]}` of ids from Discovery for devices with either the `OpenClose` or the `WindowCovering` trait.
- `AutomationSpec.parse()` validates everything in `init` blocks, so a bad LLM response fails fast with a message you can send back for a retry.
- Time starters need a street address on the structure, otherwise `isValid == false` (`MissingStructureAddressSetup`).
- Which trait MINI-RBS exposes, and the exact Kotlin signatures of `goToOpenPercentage` / `goToLiftPercentage`, still need checking on the real device.
- Only automations created via the Home APIs are visible to the app; script-editor ones aren't.

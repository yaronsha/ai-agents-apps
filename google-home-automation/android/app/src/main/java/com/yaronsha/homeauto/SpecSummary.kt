package com.yaronsha.homeauto

import com.yaronsha.homeauto.model.AutomationSpec
import com.yaronsha.homeauto.model.DelayAction
import com.yaronsha.homeauto.model.OpenCloseCommand
import com.yaronsha.homeauto.model.Weekday
import java.time.format.DateTimeFormatter

/** Plain-language view of a spec: "Fri 08:30" + one line per blind step with its clock time. */
data class SpecSummary(val schedule: String, val steps: List<Step>) {
  data class Step(val time: String, val what: String)

  companion object {
    private val HHMM = DateTimeFormatter.ofPattern("HH:mm")
    private val WEEKDAYS = setOf(Weekday.MON, Weekday.TUE, Weekday.WED, Weekday.THU, Weekday.FRI)
    private val WEEKEND = setOf(Weekday.SAT, Weekday.SUN)

    fun of(spec: AutomationSpec, deviceNames: Map<String, String>): SpecSummary {
      val days = spec.starter.weekdays.orEmpty().toSet()
      val dayText = when {
        days.isEmpty() || days.size == 7 -> "Every day"
        days == WEEKDAYS -> "Mon–Fri"
        days == WEEKEND -> "Sat–Sun"
        else -> days.sortedBy { it.ordinal }.joinToString(", ") { it.name.lowercase().replaceFirstChar(Char::uppercase) }
      }
      var t = spec.starter.localTime
      val steps = buildList {
        spec.actions.forEach { a ->
          when (a) {
            is DelayAction -> t = t.plus(a.duration)
            is OpenCloseCommand -> {
              val who = a.devices.joinToString(", ") { deviceNames[it] ?: "unknown device" }
              val pos = when (a.openPercent) { 0 -> "0% (closed)"; 100 -> "100% (open)"; else -> "${a.openPercent}% open" }
              add(Step(t.format(HHMM), "$who → $pos"))
            }
          }
        }
      }
      return SpecSummary("$dayText at ${spec.starter.at}", steps)
    }
  }
}

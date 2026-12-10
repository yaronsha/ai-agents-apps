package com.yaronsha.homeauto

import com.yaronsha.homeauto.model.AutomationSpec
import kotlin.test.Test
import kotlin.test.assertEquals

class SpecSummaryTest {
  @Test fun clockTimesAccumulateDelays() {
    val spec = AutomationSpec.parse("""{"version":1,"metadata":{"name":"x"},
      "starter":{"type":"time.schedule","at":"08:30","weekdays":["FRI"]},
      "actions":[{"type":"device.command.OpenClose","devices":["d"],"openPercent":0},{"type":"time.delay","for":"PT5M"},
        {"type":"device.command.OpenClose","devices":["d"],"openPercent":7},{"type":"time.delay","for":"PT1H"},
        {"type":"device.command.OpenClose","devices":["d","z"],"openPercent":100}]}""")
    val s = SpecSummary.of(spec, mapOf("d" to "MINI-RBS"))
    assertEquals("Fri at 08:30", s.schedule)
    assertEquals(
      listOf(SpecSummary.Step("08:30", "MINI-RBS → 0% (closed)"), SpecSummary.Step("08:35", "MINI-RBS → 7% open"),
        SpecSummary.Step("09:35", "MINI-RBS, unknown device → 100% (open)")),
      s.steps)
  }

  @Test fun dayLabels() {
    fun sched(days: String) = SpecSummary.of(AutomationSpec.parse("""{"version":1,"metadata":{"name":"x"},
      "starter":{"type":"time.schedule","at":"07:00"$days},
      "actions":[{"type":"device.command.OpenClose","devices":["d"],"openPercent":50}]}"""), emptyMap()).schedule
    assertEquals("Every day at 07:00", sched(""))
    assertEquals("Mon–Fri at 07:00", sched(""","weekdays":["MON","TUE","WED","THU","FRI"]"""))
    assertEquals("Sun, Tue at 07:00", sched(""","weekdays":["TUE","SUN"]"""))
  }
}

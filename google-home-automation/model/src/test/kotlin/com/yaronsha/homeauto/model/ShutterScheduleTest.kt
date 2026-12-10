package com.yaronsha.homeauto.model

import java.io.File
import java.time.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ShutterScheduleTest {
    private fun s(start: String = "08:00", end: String = "08:30", sp: Int = 7, ep: Int = 55, ramp: Ramp = Ramp.EASE_IN) =
        ShutterSchedule("x", listOf("d"), setOf(Weekday.SUN, Weekday.MON), LocalTime.parse(start), LocalTime.parse(end), sp, ep, ramp)

    @Test fun easeInMatchesHandMadeRoutine() {
        val steps = s().steps()
        assertEquals(listOf(7, 12, 18, 25, 34, 44, 55, 100), steps.map { it.percent })
        assertEquals(listOf("08:00", "08:05", "08:10", "08:15", "08:20", "08:25", "08:30", "08:35"), steps.map { it.at.toString() })
    }

    @Test fun exampleRoundTrips() {
        val spec = AutomationSpec.parse(File("../schema/examples/gradual-open-mini-rbs.json").readText())
        val sched = ShutterSchedule.fromSpec(spec)!!
        assertEquals(Ramp.EASE_IN, sched.ramp)
        assertEquals(LocalTime.parse("08:30"), sched.end)
        assertEquals(7 to 55, sched.startPercent to sched.endPercent)
        assertEquals(spec.actions, sched.toSpec().actions)
        assertEquals(spec.starter.cronOrNull(), sched.toSpec().starter.cronOrNull())
    }

    @Test fun linearDetected() {
        val sched = s("08:30", "09:00", 7, 44, Ramp.LINEAR)
        val back = ShutterSchedule.fromSpec(sched.toSpec())!!
        assertEquals(sched, back)
    }

    @Test fun unevenEndAddsShortLastDelay() {
        val steps = s("08:00", "08:12").steps()
        assertEquals(listOf("08:00", "08:05", "08:10", "08:12", "08:17"), steps.map { it.at.toString() })
        val spec = s("08:00", "08:12").toSpec()
        assertEquals(DelayAction("PT2M"), spec.actions[5])
    }

    @Test fun allDaysMeansNoWeekdays() {
        assertEquals(null, s().copy(weekdays = Weekday.entries.toSet()).toSpec().starter.weekdays)
    }

    @Test fun errors() {
        assertTrue(s().errors().isEmpty())
        assertTrue(s("09:00", "08:00").errors().any { "after" in it })
        assertTrue(s().copy(weekdays = emptySet()).errors().isNotEmpty())
        assertTrue(s("05:00", "10:00").errors().any { "hours" in it })
        assertTrue(s(sp = 0).errors().any { "above 0" in it })
    }
}

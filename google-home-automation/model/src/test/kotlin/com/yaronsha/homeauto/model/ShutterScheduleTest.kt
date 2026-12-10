package com.yaronsha.homeauto.model

import java.io.File
import java.time.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class ShutterScheduleTest {
    private fun s(start: String = "08:00", end: String = "08:30", ep: Int = 55, ramp: Ramp = Ramp.EASE_IN) =
        ShutterSchedule("x", listOf("d"), setOf(Weekday.SUN, Weekday.MON), LocalTime.parse(start), LocalTime.parse(end), ep, ramp)

    @Test fun evenFirstStepIsOneIncrement() {
        val steps = s("08:30", "09:00", 44, Ramp.LINEAR).steps()
        assertEquals(listOf(6, 13, 19, 25, 31, 38, 44, 100), steps.map { it.percent })
        assertEquals(listOf("08:30", "08:35", "08:40", "08:45", "08:50", "08:55", "09:00", "09:05"), steps.map { it.at.toString() })
        assertEquals(6, s("08:30", "09:00", 44, Ramp.LINEAR).startPercent)
    }

    @Test fun gradualStartsSlow() {
        assertEquals(listOf(5, 11, 17, 25, 34, 44, 55, 100), s().steps().map { it.percent })
    }

    @Test fun exampleParsesAsSchedule() {
        val spec = AutomationSpec.parse(File("../schema/examples/gradual-open-mini-rbs.json").readText())
        val sched = ShutterSchedule.fromSpec(spec)!!
        assertEquals(Ramp.EASE_IN, sched.ramp)
        assertEquals(LocalTime.parse("08:30"), sched.end)
        assertEquals(55, sched.endPercent)
        assertEquals(spec.starter.cronOrNull(), sched.toSpec().starter.cronOrNull())
    }

    @Test fun roundTrips() {
        listOf(Ramp.LINEAR, Ramp.EASE_IN).forEach { r ->
            val sched = s("08:30", "09:00", 44, r)
            assertEquals(sched, ShutterSchedule.fromSpec(sched.toSpec()))
        }
    }

    @Test fun unevenEndAddsShortLastDelay() {
        val steps = s("08:00", "08:12").steps()
        assertEquals(listOf("08:00", "08:05", "08:10", "08:12", "08:17"), steps.map { it.at.toString() })
        assertEquals(55, steps[3].percent)
        assertEquals(DelayAction("PT2M"), s("08:00", "08:12").toSpec().actions[5])
    }

    @Test fun allDaysMeansNoWeekdays() {
        assertEquals(null, s().copy(weekdays = Weekday.entries.toSet()).toSpec().starter.weekdays)
    }

    @Test fun errors() {
        assertTrue(s().errors().isEmpty())
        assertTrue(s("09:00", "08:00").errors().any { "after" in it })
        assertTrue(s().copy(weekdays = emptySet()).errors().isNotEmpty())
        assertTrue(s("05:00", "10:00").errors().any { "hours" in it })
    }
}

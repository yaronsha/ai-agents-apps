package com.yaronsha.homeauto.model

import java.io.File
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNull

class AutomationSpecTest {
    private val example = File("../schema/examples/gradual-open-mini-rbs.json").readText()

    private fun spec(starter: String = """{"type":"time.schedule","at":"07:00"}""",
                     actions: String = """[{"type":"device.command.OpenClose","devices":["b"],"openPercent":50}]""") =
        AutomationSpec.parse("""{"version":1,"metadata":{"name":"x"},"starter":$starter,"actions":$actions}""")

    @Test fun parsesExample() {
        val s = AutomationSpec.parse(example)
        assertEquals("0 0 8 ? * SUN,MON,TUE,THU *", s.starter.cronOrNull())
        assertEquals(15, s.actions.size)
        assertEquals(7, (s.actions.first() as OpenCloseCommand).openPercent)
        assertEquals(Duration.ofMinutes(5), (s.actions[1] as DelayAction).duration)
        assertEquals(setOf("MINI-RBS-BEDROOM-ID"), s.referencedDeviceIds())
    }

    @Test fun roundTrips() {
        val s = AutomationSpec.parse(example)
        assertEquals(s, AutomationSpec.parse(s.toJson()))
    }

    @Test fun dailyHasNoCron() {
        assertNull(spec().starter.cronOrNull())
        assertNull(spec("""{"type":"time.schedule","at":"07:00","weekdays":[]}""").starter.cronOrNull())
        assertNull(spec("""{"type":"time.schedule","at":"07:00","weekdays":["SAT","SUN","MON","TUE","WED","THU","FRI"]}""").starter.cronOrNull())
        assertEquals("0 30 6 ? * SUN,SAT *",
            spec("""{"type":"time.schedule","at":"06:30","weekdays":["SAT","SUN"]}""").starter.cronOrNull())
    }

    @Test fun rejectsUnknownFields() {
        assertFailsWith<Exception> { spec("""{"type":"time.schedule","at":"07:00","foo":1}""") }
    }

    @Test fun rejectsInvalidValues() {
        val bad = listOf(
            { spec("""{"type":"time.schedule","at":"8:00"}""") },
            { spec("""{"type":"time.schedule","at":"25:00"}""") },
            { spec("""{"type":"time.solar","at":"07:00"}""") },
            { spec("""{"type":"time.schedule","at":"07:00","weekdays":["MON","MON"]}""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":["b"],"openPercent":150}]""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":[],"openPercent":5}]""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":["b","b"],"openPercent":5}]""") },
            { spec(actions = """[{"type":"time.delay","for":"PT5M"}]""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":["b"],"openPercent":5},{"type":"time.delay","for":"PT0S"}]""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":["b"],"openPercent":5},{"type":"time.delay","for":"5m"}]""") },
            { spec(actions = """[{"type":"device.command.OpenClose","devices":["b"],"openPercent":5},{"type":"time.delay","for":"P1D"}]""") },
            { AutomationSpec.parse(example.replace("\"version\": 1", "\"version\": 2")) },
        )
        bad.forEachIndexed { i, f -> assertFailsWith<Exception>("case $i") { f() } }
    }
}

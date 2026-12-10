package com.yaronsha.homeauto.model

import java.io.File
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class AutomationSpecTest {
    private val example = File("../schema/examples/gradual-open-mini-rbs.json").readText()

    @Test fun parsesExample() {
        val spec = AutomationSpec.parse(example)
        assertEquals("0 0 8 ? * 1,2,3,5 *", spec.starter.cron())
        assertEquals(15, spec.actions.size)
        assertEquals(9300, (spec.actions.first() as OpenCloseCommand).liftPercent100ths)
        assertEquals(Duration.ofMinutes(5), (spec.actions[1] as DelayAction).duration)
        assertEquals(setOf("MINI-RBS-BEDROOM-ID"), spec.referencedDeviceIds())
    }

    @Test fun roundTrips() {
        val spec = AutomationSpec.parse(example)
        assertEquals(spec, AutomationSpec.parse(spec.toJson()))
    }

    @Test fun rejectsUnknownFields() {
        assertFailsWith<Exception> {
            AutomationSpec.parse("""{"version":1,"metadata":{"name":"x"},"starter":{"type":"time.schedule","at":"07:00","foo":1},"actions":[{"type":"time.delay","for":"PT1M"}]}""")
        }
    }
}

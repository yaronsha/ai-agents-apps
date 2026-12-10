package com.yaronsha.homeauto.model

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith

class AutomationSpecTest {
    private val example = File("../schema/examples/gradual-open-mini-rbs.json").readText()

    @Test fun parsesExample() {
        val spec = AutomationSpec.parse(example)
        val starter = spec.starters.single() as TimeScheduleStarter
        assertEquals("0 0 8 ? * 1,2,3,5 *", starter.cron())
        assertEquals(15, spec.actions.size)
        assertEquals(9300, (spec.actions.first() as OpenCloseCommand).liftPercent100ths)
        assertEquals(java.time.Duration.ofMinutes(5), (spec.actions[1] as DelayAction).forDuration.toDuration())
        assertEquals(setOf("MINI-RBS-BEDROOM-ID"), spec.referencedDeviceIds())
    }

    @Test fun roundTrips() {
        val spec = AutomationSpec.parse(example)
        assertEquals(spec, AutomationSpec.parse(spec.toJson()))
    }

    @Test fun parsesNestedConditionsAndParallel() {
        val spec = AutomationSpec.parse("""
          {"version":1,"metadata":{"name":"door"},
           "starters":[{"type":"device.state","device":"d1","attribute":"BooleanState.stateValue","op":"eq","value":false},{"type":"manual"}],
           "conditions":[{"type":"or","conditions":[{"type":"time.between","after":"sunset","before":"06:00"},
                          {"type":"not","condition":{"type":"device.state","device":"l1","attribute":"OnOff.onOff","op":"eq","value":true}}]}],
           "suppressFor":"PT30M",
           "actions":[{"type":"parallel","actions":[{"type":"device.command.OnOff","devices":["l1"],"on":true},
                      {"type":"assistant.broadcast","message":"Door opened"}]}]}
        """)
        assertEquals(ManualStarter, spec.starters[1])
        assertEquals(setOf("d1", "l1"), spec.referencedDeviceIds())
    }

    @Test fun rejectsUnknownFields() {
        assertFailsWith<Exception> {
            AutomationSpec.parse("""{"version":1,"metadata":{"name":"x"},"starters":[{"type":"manual","foo":1}],"actions":[{"type":"time.delay","for":"PT1M"}]}""")
        }
    }
}

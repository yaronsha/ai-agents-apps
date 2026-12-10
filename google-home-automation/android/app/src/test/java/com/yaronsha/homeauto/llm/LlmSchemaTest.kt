package com.yaronsha.homeauto.llm

import com.yaronsha.homeauto.model.Ramp
import com.yaronsha.homeauto.model.ShutterSchedule
import com.yaronsha.homeauto.model.Weekday
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import java.time.LocalTime
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue

class LlmSchemaTest {
  @Test fun strictMakesOptionalsNullable() {
    val s = OpenAiClient.toStrict(Json.parseToJsonElement(
      """{"type":"object","properties":{"a":{"type":"string","minLength":1},"b":{"const":1}},"required":["b"]}""")).jsonObject
    assertEquals("""["a","b"]""", s["required"].toString())
    assertTrue("null" in s["properties"]!!.jsonObject["a"].toString())
    assertTrue("minLength" !in s.toString() && "\"enum\":[1]" in s.toString())
    assertEquals("false", s["additionalProperties"].toString())
  }

  @Test fun outputTextSkipsEmptyMessage() {
    val res = Json.parseToJsonElement("""{"output":[{"type":"reasoning"},
      {"type":"message","content":[{"type":"output_text","text":""}]},
      {"type":"message","content":[{"type":"output_text","text":"{\"a\":1}"}]}]}""").jsonObject
    assertEquals("{\"a\":1}", OpenAiClient.outputText(res))
  }

  @Test fun patchAppliesOnlyGivenFields() {
    val s = ShutterSchedule("n", listOf("d"), setOf(Weekday.SUN), LocalTime.of(8, 0), LocalTime.of(8, 30), 7, 55)
    val (next, changed) = FormPatch(weekdays = listOf(Weekday.FRI), end = "09:00", endPercent = 44, startPercent = 7).applyTo(s)
    assertEquals(setOf("weekdays", "end", "endPercent"), changed)
    assertEquals(s.copy(weekdays = setOf(Weekday.FRI), end = LocalTime.of(9, 0), endPercent = 44), next)
    assertEquals(Ramp.EASE_IN, next.ramp)
  }
}

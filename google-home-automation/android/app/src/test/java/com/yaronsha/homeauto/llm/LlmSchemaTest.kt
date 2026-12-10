package com.yaronsha.homeauto.llm

import com.yaronsha.homeauto.model.AutomationSpec
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

class LlmSchemaTest {
  private val base = File("../../schema/automation.schema.json").readText()
  private val devices = listOf(DeviceOption("dev-1", "MINI-RBS", "Bedroom"), DeviceOption("dev-2", "Living", null))

  @Test fun deviceIdBecomesEnum() {
    val s = LlmPrompt.schemaFor(base, devices)
    val id = s["\$defs"]!!.jsonObject["DeviceId"]!!.jsonObject
    assertEquals(listOf("dev-1", "dev-2"), id["enum"]!!.jsonArray.map { it.jsonPrimitive.content })
    assertFalse("\$schema" in s)
  }

  @Test fun strictMakesEverythingRequired() {
    val s = OpenAiClient.toStrict(LlmPrompt.schemaFor(base, devices)) as JsonObject
    val text = s.toString()
    listOf("uniqueItems", "contains", "minLength", "\"const\"").forEach { assertFalse(it in text, it) }
    fun check(o: JsonObject) {
      o["properties"]?.jsonObject?.let { p ->
        assertEquals(p.keys, o["required"]!!.jsonArray.map { it.jsonPrimitive.content }.toSet())
        assertEquals("false", o["additionalProperties"].toString())
      }
      o.values.forEach { v ->
        if (v is JsonObject) check(v)
        if (v is kotlinx.serialization.json.JsonArray) v.filterIsInstance<JsonObject>().forEach(::check)
      }
    }
    check(s)
    val weekdays = s["properties"]!!.jsonObject["starter"]!!.jsonObject["properties"]!!.jsonObject["weekdays"].toString()
    assertTrue("\"null\"" in weekdays)
  }

  @Test fun nullOptionalsParse() {
    val spec = AutomationSpec.parse("""{"version":1,"metadata":{"name":"x","description":null},
      "starter":{"type":"time.schedule","at":"07:00","weekdays":null},
      "actions":[{"type":"device.command.OpenClose","devices":["dev-1"],"openPercent":30}]}""")
    assertEquals(null, spec.starter.cronOrNull())
  }

  @Test fun outputTextSkipsEmptyMessage() {
    val res = Json.parseToJsonElement("""{"output":[{"type":"reasoning"},
      {"type":"message","content":[{"type":"output_text","text":""}]},
      {"type":"message","content":[{"type":"output_text","text":"{\"a\":1}"}]}]}""").jsonObject
    assertEquals("{\"a\":1}", OpenAiClient.outputText(res))
  }

  @Test fun promptListsDevicesAndNames() {
    val p = LlmPrompt.system(devices, listOf("Morning"))
    assertTrue("dev-1: \"MINI-RBS\" in Bedroom" in p && "- Morning" in p)
  }
}

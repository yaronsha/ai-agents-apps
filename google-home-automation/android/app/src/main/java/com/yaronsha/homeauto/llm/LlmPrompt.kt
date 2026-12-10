package com.yaronsha.homeauto.llm

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/** A device the LLM may target. */
data class DeviceOption(val id: String, val name: String, val room: String?)

/** One turn of an LLM conversation (provider-neutral). */
data class LlmMessage(val role: Role, val text: String) {
  enum class Role { USER, ASSISTANT }
}

/** Provider-neutral: returns raw JSON text that should match [schema]. */
interface LlmClient {
  suspend fun generateJson(system: String, messages: List<LlmMessage>, schema: JsonObject): String
}

object LlmPrompt {
  /**
   * automation.schema.json with $defs.DeviceId replaced by an enum of real ids,
   * and draft-2020-12 meta keys dropped (providers reject them).
   */
  fun schemaFor(baseSchema: String, devices: List<DeviceOption>): JsonObject {
    require(devices.isNotEmpty()) { "no window-covering devices in this structure" }
    val root = Json.parseToJsonElement(baseSchema).jsonObject
    val defs = root.getValue("\$defs").jsonObject
    val deviceId = buildJsonObject {
      put("description", "HomeDevice id. See the device list in the system prompt.")
      put("type", "string")
      put("enum", JsonArray(devices.map { JsonPrimitive(it.id) }))
    }
    return JsonObject(
      root.filterKeys { it != "\$schema" && it != "\$id" } +
        ("\$defs" to JsonObject(defs + ("DeviceId" to deviceId)))
    )
  }

  fun system(devices: List<DeviceOption>, existingNames: Collection<String>): String = buildString {
    appendLine("You turn a user's request into one Google Home automation, as JSON matching the given schema.")
    appendLine("Only window coverings (blinds) can be controlled. openPercent: 0 = closed, 100 = fully open.")
    appendLine("Times are 24h local HH:MM. Omit weekdays for every day. Delays are ISO-8601 (PT5M, PT30S).")
    appendLine("Gradual changes = several OpenClose steps separated by time.delay actions.")
    appendLine("If the user names no blind and there is only one, use it. Use device ids only from this list:")
    devices.forEach { appendLine("- ${it.id}: \"${it.name}\"${it.room?.let { r -> " in $r" } ?: ""}") }
    if (existingNames.isNotEmpty()) {
      appendLine("metadata.name must be short, human-readable and differ from these existing automations:")
      existingNames.forEach { appendLine("- $it") }
    } else {
      appendLine("metadata.name must be short and human-readable.")
    }
    append("Reply with the JSON only.")
  }

  fun retry(error: String): String =
    "That JSON was rejected: $error\nReturn a corrected JSON object that fixes this."
}

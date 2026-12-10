package com.yaronsha.homeauto.llm

import android.util.Log
import com.yaronsha.homeauto.model.Ramp
import com.yaronsha.homeauto.model.ShutterSchedule
import com.yaronsha.homeauto.model.Weekday
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.time.LocalTime

/** Fields the LLM may set; null = leave the form as is. */
@Serializable
data class FormPatch(
  val name: String? = null,
  val weekdays: List<Weekday>? = null,
  val start: String? = null,
  val end: String? = null,
  val startPercent: Int? = null,
  val endPercent: Int? = null,
  val ramp: Ramp? = null,
  val shutterId: String? = null,
) {
  /** Applies the patch; returns the new schedule and the names of fields that changed. */
  fun applyTo(s: ShutterSchedule): Pair<ShutterSchedule, Set<String>> {
    var r = s
    val changed = mutableSetOf<String>()
    fun <T> set(field: String, v: T?, cur: T, f: (T) -> ShutterSchedule) {
      if (v != null && v != cur) { r = f(v); changed += field }
    }
    set("name", name?.takeIf { it.isNotBlank() }, r.name) { r.copy(name = it) }
    set("weekdays", weekdays?.takeIf { it.isNotEmpty() }?.toSet(), r.weekdays) { r.copy(weekdays = it) }
    set("start", start?.let(::time), r.start) { r.copy(start = it) }
    set("end", end?.let(::time), r.end) { r.copy(end = it) }
    set("startPercent", startPercent?.coerceIn(1, 100), r.startPercent) { r.copy(startPercent = it) }
    set("endPercent", endPercent?.coerceIn(0, 100), r.endPercent) { r.copy(endPercent = it) }
    set("ramp", ramp, r.ramp) { r.copy(ramp = it) }
    set("shutter", shutterId?.let(::listOf), r.deviceIds) { r.copy(deviceIds = it) }
    return r to changed
  }

  private fun time(s: String): LocalTime? = runCatching { LocalTime.parse(s) }.getOrNull()
}

data class ShutterOption(val id: String, val name: String, val room: String?)

/** Spoken/typed request -> [FormPatch]. Never creates anything itself. */
class FormFiller(private val llm: LlmClient) {
  private val json = Json { ignoreUnknownKeys = true; explicitNulls = false }

  suspend fun fill(request: String, current: ShutterSchedule, shutters: List<ShutterOption>): FormPatch {
    val raw = llm.generateJson(system(current, shutters), listOf(LlmMessage(LlmMessage.Role.USER, request)), schema(shutters))
    Log.i("HomeAuto", "form patch: $raw")
    return json.decodeFromString(FormPatch.serializer(), raw)
  }

  private fun system(s: ShutterSchedule, shutters: List<ShutterOption>) = buildString {
    appendLine("You fill in a form for a morning shutter-opening schedule. The user may speak Hebrew or English.")
    appendLine("The shutter opens gradually from start time/start % to end time/end %, in 5-minute steps,")
    appendLine("then goes to 100% five minutes after the end time (fixed, not editable).")
    appendLine("Set only the fields the user mentions. Use null for everything else.")
    appendLine("Times are 24h HH:MM. Percent 0 = closed, 100 = open.")
    appendLine("startPercent is never 0: the first step already opens the shutter a little.")
    appendLine("Days: SUN..SAT. In Israel weekdays / ימי חול / ימי עבודה = SUN, MON, TUE, WED, THU. Weekend / סוף שבוע = FRI, SAT. Every day = all seven.")
    appendLine("ramp: EASE_IN = gradual, slow at first (default). LINEAR = even steps.")
    appendLine("name: only if the user names the schedule.")
    if (shutters.size > 1) {
      appendLine("shutterId, from this list:")
      shutters.forEach { appendLine("- ${it.id}: \"${it.name}\"${it.room?.let { r -> " in $r" } ?: ""}") }
    }
    appendLine("Current form: days=${s.weekdays.sortedBy { it.ordinal }}, start=${s.start}, end=${s.end}, " +
      "startPercent=${s.startPercent}, endPercent=${s.endPercent}, ramp=${s.ramp}, name=\"${s.name}\".")
    append("Reply with the JSON only.")
  }

  private fun schema(shutters: List<ShutterOption>): JsonObject {
    val hhmm = buildJsonObject { put("type", "string"); put("pattern", "^([01]\\d|2[0-3]):[0-5]\\d$") }
    val pct = buildJsonObject { put("type", "integer"); put("minimum", 0); put("maximum", 100) }
    val base = buildJsonObject {
      put("type", "object")
      put("additionalProperties", false)
      putJsonObject("properties") {
        putJsonObject("name") { put("type", "string") }
        putJsonObject("weekdays") {
          put("type", "array")
          put("items", buildJsonObject { put("enum", JsonArray(Weekday.entries.map { JsonPrimitive(it.name) })) })
        }
        put("start", hhmm)
        put("end", hhmm)
        put("startPercent", pct)
        put("endPercent", pct)
        putJsonObject("ramp") { put("enum", JsonArray(Ramp.entries.map { JsonPrimitive(it.name) })) }
        if (shutters.size > 1) {
          putJsonObject("shutterId") { put("enum", JsonArray(shutters.map { JsonPrimitive(it.id) })) }
        }
      }
      put("required", JsonArray(emptyList()))
    }
    return OpenAiClient.toStrict(base) as JsonObject
  }
}

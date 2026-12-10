package com.yaronsha.homeauto.llm

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import java.net.HttpURLConnection
import java.net.URL

/** OpenAI Responses API with strict json_schema output. */
class OpenAiClient(
  private val apiKey: String,
  private val model: String,
  private val reasoningEffort: String = "low",
) : LlmClient {

  override suspend fun generateJson(system: String, messages: List<LlmMessage>, schema: JsonObject): String {
    require(apiKey.isNotBlank()) { "OPENAI_API_KEY missing from local.properties" }
    val body = buildJsonObject {
      put("model", model)
      put("instructions", system)
      put("input", buildJsonArray {
        messages.forEach { m ->
          add(buildJsonObject {
            put("role", if (m.role == LlmMessage.Role.USER) "user" else "assistant")
            put("content", m.text)
          })
        }
      })
      put("reasoning", buildJsonObject { put("effort", reasoningEffort) })
      put("store", false)
      put("text", buildJsonObject {
        put("format", buildJsonObject {
          put("type", "json_schema")
          put("name", "automation_spec")
          put("strict", true)
          put("schema", toStrict(schema))
        })
      })
    }
    val res = withContext(Dispatchers.IO) { post(body.toString()) }
    return outputText(Json.parseToJsonElement(res).jsonObject)
  }

  private fun post(body: String): String {
    val conn = URL("https://api.openai.com/v1/responses").openConnection() as HttpURLConnection
    try {
      conn.requestMethod = "POST"
      conn.connectTimeout = 15_000
      conn.readTimeout = 90_000
      conn.doOutput = true
      conn.setRequestProperty("Authorization", "Bearer $apiKey")
      conn.setRequestProperty("Content-Type", "application/json")
      conn.outputStream.use { it.write(body.toByteArray()) }
      val code = conn.responseCode
      val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
        ?.bufferedReader()?.use { it.readText() }.orEmpty()
      if (code !in 200..299) throw LlmHttpException(code, text.take(500))
      return text
    } finally {
      conn.disconnect()
    }
  }

  companion object {
    /** First non-empty output_text across message items (Luna sometimes adds an empty extra message). */
    fun outputText(res: JsonObject): String {
      val parts = res["output"]?.jsonArray.orEmpty()
        .map { it.jsonObject }
        .filter { it["type"]?.jsonPrimitive?.contentOrNull == "message" }
        .flatMap { it["content"]?.jsonArray.orEmpty().map { c -> c.jsonObject } }
      parts.firstOrNull { it["type"]?.jsonPrimitive?.contentOrNull == "refusal" }?.let {
        error("LLM refused: ${it["refusal"]?.jsonPrimitive?.contentOrNull}")
      }
      return parts
        .filter { it["type"]?.jsonPrimitive?.contentOrNull == "output_text" }
        .mapNotNull { it["text"]?.jsonPrimitive?.contentOrNull }
        .firstOrNull { it.isNotBlank() }
        ?: error("No output_text in response (status=${res["status"]}, incomplete=${res["incomplete_details"]})")
    }

    // Keywords strict mode rejects or ignores; our Kotlin model enforces them after parsing.
    private val DROP = setOf("\$schema", "\$id", "uniqueItems", "contains", "minLength", "maxLength", "title")

    /**
     * Strict mode: every property listed in `required` (optional ones become nullable),
     * additionalProperties:false, `const` -> single-value `enum`.
     */
    fun toStrict(e: JsonElement): JsonElement = when (e) {
      is JsonArray -> JsonArray(e.map(::toStrict))
      is JsonObject -> {
        val o = e.filterKeys { it !in DROP }.mapValues { (k, v) ->
          if (k == "properties" || k == "\$defs") JsonObject(v.jsonObject.mapValues { toStrict(it.value) }) else toStrict(v)
        }.toMutableMap()
        o.remove("const")?.let { o["enum"] = JsonArray(listOf(it)) }
        val props = o["properties"]?.jsonObject
        if (props != null) {
          val req = o["required"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty().toSet()
          o["properties"] = JsonObject(props.mapValues { (k, v) ->
            if (k in req) v else JsonObject(mapOf("anyOf" to JsonArray(listOf(v, JsonObject(mapOf("type" to JsonPrimitive("null")))))))
          })
          o["required"] = JsonArray(props.keys.map(::JsonPrimitive))
          o["additionalProperties"] = JsonPrimitive(false)
        }
        JsonObject(o)
      }
      is JsonPrimitive, JsonNull -> e
    }
  }
}

class LlmHttpException(val code: Int, body: String) : RuntimeException("OpenAI HTTP $code: $body")

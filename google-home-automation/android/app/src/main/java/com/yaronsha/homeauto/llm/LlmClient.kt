package com.yaronsha.homeauto.llm

import kotlinx.serialization.json.JsonObject

/** One turn of an LLM conversation (provider-neutral). */
data class LlmMessage(val role: Role, val text: String) {
  enum class Role { USER, ASSISTANT }
}

/** Provider-neutral: returns raw JSON text that should match [schema]. */
interface LlmClient {
  suspend fun generateJson(system: String, messages: List<LlmMessage>, schema: JsonObject): String
}

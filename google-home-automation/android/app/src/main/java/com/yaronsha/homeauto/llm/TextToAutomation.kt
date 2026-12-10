package com.yaronsha.homeauto.llm

import android.content.Context
import android.util.Log
import com.google.home.HomeDevice
import com.google.home.Structure
import com.google.home.automation.Automation
import com.google.home.matter.standard.WindowCoveringDevice
import com.yaronsha.homeauto.AutomationTranslator
import com.yaronsha.homeauto.SpecStore
import com.yaronsha.homeauto.model.AutomationSpec
import kotlinx.coroutines.flow.first

private const val TAG = "HomeAuto"
private const val SCHEMA_ASSET = "automation.schema.json"

/**
 * Request text -> LLM JSON -> AutomationSpec -> DraftAutomation -> createAutomation.
 * Any parse / translate / create error goes back to the LLM once.
 */
class TextToAutomation(
  private val context: Context,
  private val llm: LlmClient,
  private val maxAttempts: Int = 2,
) {
  data class Result(val automation: Automation, val spec: AutomationSpec, val attempts: Int)

  suspend fun create(structure: Structure, request: String): Result {
    val devices: Set<HomeDevice> = structure.devices().first()
    val coverings = devices.filter { it.has(WindowCoveringDevice) }
    val roomNames = structure.rooms().first().associate { it.id to it.name }
    val options = coverings.map { DeviceOption(it.id.id, it.name, it.roomId?.let(roomNames::get)) }
    val existing = structure.automations().first().map { it.name }

    val schemaText = context.assets.open(SCHEMA_ASSET).bufferedReader().use { it.readText() }
    val schema = LlmPrompt.schemaFor(schemaText, options)
    val system = LlmPrompt.system(options, existing)
    val translator = AutomationTranslator(structure, devices)
    val messages = mutableListOf(LlmMessage(LlmMessage.Role.USER, request))

    var lastError: Exception? = null
    for (attempt in 1..maxAttempts) {
      val raw = llm.generateJson(system, messages, schema)
      Log.i(TAG, "LLM attempt $attempt: $raw")
      try {
        val spec = AutomationSpec.parse(stripFences(raw))
        val created = structure.createAutomation(translator.translate(spec))
        SpecStore(context).put(created.id.id, spec)
        Log.i(TAG, "created ${created.id} valid=${created.isValid} issues=${created.validationIssues}")
        return Result(created, spec, attempt)
      } catch (e: Exception) {
        Log.w(TAG, "attempt $attempt rejected", e)
        lastError = e
        messages += LlmMessage(LlmMessage.Role.ASSISTANT, raw)
        messages += LlmMessage(LlmMessage.Role.USER, LlmPrompt.retry(e.message ?: e.toString()))
      }
    }
    throw IllegalStateException("LLM output rejected after $maxAttempts attempts: ${lastError?.message}", lastError)
  }

  private fun stripFences(s: String): String =
    s.trim().removePrefix("```json").removePrefix("```").removeSuffix("```").trim()
}

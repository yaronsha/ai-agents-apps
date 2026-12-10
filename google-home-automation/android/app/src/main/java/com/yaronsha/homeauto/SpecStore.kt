package com.yaronsha.homeauto

import android.content.Context
import android.util.Log
import com.google.home.automation.Automation
import com.yaronsha.homeauto.model.AutomationSpec

/**
 * AutomationSpec JSON per automation. Written to the automation's custom app data (travels with
 * the automation) and to local prefs (fast, and covers automations created before custom data).
 */
class SpecStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("homeauto_specs", Context.MODE_PRIVATE)

  suspend fun load(a: Automation): AutomationSpec? {
    // Custom app data first (may have been edited on another phone); prefs as the fallback.
    val remote = runCatching { a.getValue(KEY) }.getOrNull()
    remote?.let(::parse)?.let { spec ->
      prefs.edit().putString(a.id.id, remote).apply()
      return spec
    }
    return prefs.getString(a.id.id, null)?.let(::parse)
  }

  suspend fun save(a: Automation, spec: AutomationSpec) {
    val json = spec.toJson()
    prefs.edit().putString(a.id.id, json).apply()
    runCatching { a.updateValue(KEY, json) }.onFailure { Log.w(TAG, "custom app data write failed", it) }
  }

  fun forget(automationId: String) = prefs.edit().remove(automationId).apply()

  private fun parse(json: String) = runCatching { AutomationSpec.parse(json) }.getOrNull()

  private companion object {
    const val KEY = "spec"
    const val TAG = "HomeAuto"
  }
}

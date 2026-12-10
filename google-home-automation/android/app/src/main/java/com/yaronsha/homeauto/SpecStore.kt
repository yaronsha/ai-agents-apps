package com.yaronsha.homeauto

import android.content.Context
import com.yaronsha.homeauto.model.AutomationSpec

/** AutomationSpec JSON per automation id, so the list can describe it and edits can resend it. */
class SpecStore(context: Context) {
  private val prefs = context.applicationContext.getSharedPreferences("homeauto_specs", Context.MODE_PRIVATE)

  fun put(automationId: String, spec: AutomationSpec) = prefs.edit().putString(automationId, spec.toJson()).apply()

  fun get(automationId: String): AutomationSpec? =
    prefs.getString(automationId, null)?.let { runCatching { AutomationSpec.parse(it) }.getOrNull() }

  fun remove(automationId: String) = prefs.edit().remove(automationId).apply()
}

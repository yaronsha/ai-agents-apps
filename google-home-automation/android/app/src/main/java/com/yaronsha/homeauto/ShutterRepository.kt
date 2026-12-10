package com.yaronsha.homeauto

import android.util.Log
import com.google.home.HomeDevice
import com.google.home.Structure
import com.google.home.automation.Automation
import com.yaronsha.homeauto.model.ShutterSchedule

private const val TAG = "HomeAuto"

/** Create / edit / delete shutter schedules as Google Home automations. */
class ShutterRepository(private val structure: Structure, private val store: SpecStore) {

  suspend fun create(devices: Collection<HomeDevice>, schedule: ShutterSchedule): Automation {
    val spec = schedule.toSpec()
    val created = structure.createAutomation(AutomationTranslator(structure, devices).translate(spec))
    Log.i(TAG, "created ${created.id} valid=${created.isValid}")
    store.save(created, spec)
    return created
  }

  /** In-place update keeps the automation id; falls back to delete + create. */
  suspend fun update(existing: Automation, devices: Collection<HomeDevice>, schedule: ShutterSchedule): Automation {
    val spec = schedule.toSpec()
    val draft = AutomationTranslator(structure, devices).translate(spec)
    val updated = try {
      existing.update {
        name = draft.name
        description = draft.description
        automationGraph = draft.automationGraph
      }
    } catch (e: Exception) {
      Log.w(TAG, "in-place update failed, recreating", e)
      delete(existing)
      return create(devices, schedule)
    }
    store.save(updated, spec)
    return updated
  }

  suspend fun setActive(a: Automation, active: Boolean): Automation = a.update { isActive = active }

  suspend fun delete(a: Automation) {
    structure.deleteAutomation(a)
    store.forget(a.id.id)
  }
}

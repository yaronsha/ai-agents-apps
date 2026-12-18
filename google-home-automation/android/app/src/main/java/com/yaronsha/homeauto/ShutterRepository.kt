package com.yaronsha.homeauto

import android.util.Log
import com.google.home.HomeDevice
import com.google.home.Structure
import com.google.home.automation.Automation
import com.yaronsha.homeauto.model.ShutterSchedule
import kotlinx.coroutines.CancellationException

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

  /** In-place update keeps the automation id; falls back to create + delete (never lose the old one first). */
  suspend fun update(existing: Automation, devices: Collection<HomeDevice>, schedule: ShutterSchedule): Automation {
    val spec = schedule.toSpec()
    val draft = AutomationTranslator(structure, devices).translate(spec)
    val updated = try {
      stoppingIfRunning(existing) {
        existing.update {
          name = draft.name
          description = draft.description
          automationGraph = draft.automationGraph
        }
      }
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      Log.w(TAG, "in-place update failed, recreating", e)
      val created = create(devices, schedule)
      runCatching { delete(existing) }.onFailure { Log.w(TAG, "old automation ${existing.id} not deleted", it) }
      return created
    }
    store.save(updated, spec)
    return updated
  }

  suspend fun setActive(a: Automation, active: Boolean): Automation =
    stoppingIfRunning(a) { a.update { isActive = active } }

  suspend fun delete(a: Automation) {
    stoppingIfRunning(a) { structure.deleteAutomation(a) }
    store.forget(a.id.id)
  }

  /** Stops the current run (shutter stays where it is; the schedule keeps running on its next day). */
  suspend fun stop(a: Automation) {
    a.stop()
    Log.i(TAG, "stopped ${a.id}")
  }

  /**
   * Google Home refuses to change or delete an automation while it's mid-run
   * ("9: Running automation not updatable. First stop ..."). Stop the run, then retry once.
   */
  private suspend fun <T> stoppingIfRunning(a: Automation, block: suspend () -> T): T =
    try {
      block()
    } catch (e: CancellationException) {
      throw e
    } catch (e: Exception) {
      if (!isRunningError(e)) throw e
      Log.i(TAG, "${a.id} is running; stopping it before retrying", e)
      a.stop()
      block()
    }
}

internal fun isRunningError(e: Throwable): Boolean =
  generateSequence(e) { it.cause }.any { it.message?.contains("not updatable", ignoreCase = true) == true }

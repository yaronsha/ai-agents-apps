package com.yaronsha.homeauto

import com.google.home.HomeDevice
import com.google.home.Structure
import com.google.home.automation.ActionNodeDsl
import com.google.home.automation.DraftAutomation
import com.google.home.automation.SequentialFlowBuilder
import com.google.home.automation.automation
import com.google.home.google.Time
import com.google.home.matter.standard.WindowCovering
import com.google.home.matter.standard.WindowCoveringDevice
import com.yaronsha.homeauto.model.AutomationSpec
import com.yaronsha.homeauto.model.DelayAction
import com.yaronsha.homeauto.model.OpenCloseCommand

/**
 * AutomationSpec (our JSON) -> Home APIs DraftAutomation.
 *
 * Scope v1: time starter (optionally on weekdays), Matter WindowCovering lift, delays.
 * Throws IllegalArgumentException with an LLM-readable message on anything it can't map.
 */
class AutomationTranslator(
  private val structure: Structure,
  devices: Collection<HomeDevice>,
) {
  private val devicesById: Map<String, HomeDevice> = devices.associateBy { it.id.id }

  fun translate(spec: AutomationSpec): DraftAutomation {
    validateDevices(spec)
    return automation {
      name = spec.metadata.name
      description = spec.metadata.description.orEmpty()
      isActive = true
      sequential {
        addStarter(spec)
        spec.actions.forEach { action ->
          when (action) {
            is OpenCloseCommand ->
              if (action.devices.size == 1) {
                setOpenPercent(device(action.devices.single()), action.openPercent)
              } else {
                parallel { action.devices.forEach { setOpenPercent(device(it), action.openPercent) } }
              }
            is DelayAction -> delayFor(action.duration)
          }
        }
      }
    }
  }

  private fun SequentialFlowBuilder.addStarter(spec: AutomationSpec) {
    val cron = spec.starter.cronOrNull()
    if (cron == null) {
      starter(structure, Time.ScheduledTimeEvent) {
        parameter(Time.ScheduledTimeEvent.clockTime(spec.starter.localTime))
      }
    } else {
      starter(structure, Time.RecurringClockTimeScheduledEvent) {
        parameter(Time.RecurringClockTimeScheduledEvent.cronExpression(cron))
      }
    }
  }

  /** openPercent: 0 = closed, 100 = open. Matter lift percent100ths is inverted (0 = open). */
  private fun ActionNodeDsl.setOpenPercent(device: HomeDevice, openPercent: Int) {
    action(device, WindowCoveringDevice) {
      command(
        when (openPercent) {
          100 -> WindowCovering.upOrOpen()
          0 -> WindowCovering.downOrClose()
          else -> WindowCovering.goToLiftPercentage(liftPercent100ths(openPercent))
        }
      )
    }
  }

  private fun device(id: String): HomeDevice = devicesById.getValue(id)

  private fun validateDevices(spec: AutomationSpec) {
    val ids = spec.referencedDeviceIds()
    val unknown = ids - devicesById.keys
    require(unknown.isEmpty()) { "unknown device ids: $unknown" }
    val notCoverings = ids.filterNot { devicesById.getValue(it).has(WindowCoveringDevice) }
    require(notCoverings.isEmpty()) {
      "devices without WindowCovering: ${notCoverings.map { devicesById.getValue(it).name }}"
    }
  }

  companion object {
    fun liftPercent100ths(openPercent: Int): UShort = ((100 - openPercent) * 100).toUShort()
  }
}

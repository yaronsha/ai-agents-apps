package com.yaronsha.homeauto

import android.content.Context
import android.util.Log
import androidx.compose.runtime.MutableState
import androidx.lifecycle.viewModelScope
import com.example.googlehomeapisampleapp.MainActivity
import com.example.googlehomeapisampleapp.viewmodel.HomeAppViewModel
import com.google.home.HomeDevice
import com.google.home.Structure
import com.google.home.automation.Automation
import com.google.home.matter.standard.WindowCoveringDevice
import com.yaronsha.homeauto.model.AutomationSpec
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

private const val TAG = "HomeAuto"
private const val EXAMPLE_ASSET = "gradual-open-mini-rbs.json"
private const val EXAMPLE_DEVICE_PLACEHOLDER = "MINI-RBS-BEDROOM-ID"
private const val EXAMPLE_DEVICE_NAME = "MINI-RBS"

/** Parse + translate + createAutomation. Returns the created automation. */
suspend fun createAutomationFromJson(
  structure: Structure,
  devices: Collection<HomeDevice>,
  json: String,
): Automation {
  val spec = AutomationSpec.parse(json)
  val draft = AutomationTranslator(structure, devices).translate(spec)
  return structure.createAutomation(draft)
}

/** Step-1 test: load the bundled MINI-RBS example, bind it to the real device, create it. */
fun HomeAppViewModel.createExampleAutomation(context: Context, isPending: MutableState<Boolean>) {
  viewModelScope.launch {
    val structure = selectedStructureVM.value?.structure
    if (structure == null) {
      MainActivity.showError(this, "No structure selected")
      return@launch
    }
    isPending.value = true
    try {
      val devices = structure.devices().first()
      val blind = devices.firstOrNull { it.name == EXAMPLE_DEVICE_NAME && it.has(WindowCoveringDevice) }
        ?: error("No WindowCovering device named $EXAMPLE_DEVICE_NAME in ${structure.name}")
      val json = context.assets.open(EXAMPLE_ASSET).bufferedReader().use { it.readText() }
        .replace(EXAMPLE_DEVICE_PLACEHOLDER, blind.id.id)
      // Names must be unique per structure; the example reuses the Google Home routine's name.
      val spec = AutomationSpec.parse(json).let { it.copy(metadata = it.metadata.copy(name = it.metadata.name.take(90) + " [app]")) }
      val created = createAutomationFromJson(structure, devices, spec.toJson())
      SpecStore(context).put(created.id.id, spec)
      Log.i(TAG, "created ${created.id} valid=${created.isValid} issues=${created.validationIssues}")
      if (created.isValid) {
        MainActivity.showInfo(this, "Created \"${created.name}\"")
      } else {
        MainActivity.showWarning(this, "Created but invalid: ${created.validationIssues}")
      }
    } catch (e: Exception) {
      if (e.message?.contains("DUPLICATE_AUTOMATION_NAME") == true) {
        MainActivity.showError(this, "An automation with this name already exists. Delete it first.")
        return@launch
      }
      Log.e(TAG, "createExampleAutomation failed", e)
      MainActivity.showError(this, "Create from JSON failed: ${e.message ?: e}")
    } finally {
      isPending.value = false
    }
  }
}

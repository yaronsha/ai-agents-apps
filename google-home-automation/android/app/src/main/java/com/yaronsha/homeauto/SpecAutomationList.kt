package com.yaronsha.homeauto

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.example.googlehomeapisampleapp.MainActivity
import com.example.googlehomeapisampleapp.viewmodel.HomeAppViewModel
import com.google.home.HomeDevice
import com.google.home.automation.Automation
import kotlinx.coroutines.launch

private const val TAG = "SpecAutomationList"

/** Automations this app created, described from their saved JSON. */
@Composable
fun SpecAutomationList(homeAppVM: HomeAppViewModel) {
  val structure = homeAppVM.selectedStructureVM.collectAsState().value?.structure ?: return
  val context = LocalContext.current
  val store = remember { SpecStore(context) }
  val automations by remember(structure) { structure.automations() }.collectAsState(initial = emptySet())
  val devices by remember(structure) { structure.devices() }.collectAsState(initial = emptySet<HomeDevice>())
  val names = devices.associate { it.id.id to it.name }
  val scope = rememberCoroutineScope()
  var toDelete by remember { mutableStateOf<Automation?>(null) }

  if (automations.isEmpty()) {
    Text("No automations yet.", modifier = Modifier.padding(16.dp))
  }
  Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(horizontal = 16.dp)) {
    automations.sortedBy { it.name }.forEach { a ->
      Card(modifier = Modifier.fillMaxWidth()) {
        Row(modifier = Modifier.padding(12.dp), verticalAlignment = Alignment.Top) {
          Column(modifier = Modifier.weight(1f)) {
            Text(a.name, style = MaterialTheme.typography.titleMedium)
            val spec = store.get(a.id.id)
            if (spec == null) {
              Text("Created before summaries were saved.", style = MaterialTheme.typography.bodySmall)
            } else {
              val s = SpecSummary.of(spec, names)
              Text(s.schedule, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(top = 4.dp))
              s.steps.forEach { step ->
                Row {
                  Text(step.time, fontFamily = FontFamily.Monospace, modifier = Modifier.width(56.dp))
                  Text(step.what)
                }
              }
            }
            if (!a.isActive) Text("Paused", color = MaterialTheme.colorScheme.error)
          }
          IconButton(onClick = { toDelete = a }) { Icon(Icons.Default.Delete, contentDescription = "Delete") }
        }
      }
    }
  }

  toDelete?.let { a ->
    AlertDialog(
      onDismissRequest = { toDelete = null },
      title = { Text("Delete automation?") },
      text = { Text("\"${a.name}\" will be removed from Google Home.") },
      confirmButton = {
        TextButton(onClick = {
          toDelete = null
          scope.launch {
            try {
              structure.deleteAutomation(a)
              store.remove(a.id.id)
            } catch (e: Exception) {
              MainActivity.showError(TAG, "Delete failed: ${e.message ?: e}")
            }
          }
        }) { Text("Delete") }
      },
      dismissButton = { TextButton(onClick = { toDelete = null }) { Text("Cancel") } },
    )
  }
}

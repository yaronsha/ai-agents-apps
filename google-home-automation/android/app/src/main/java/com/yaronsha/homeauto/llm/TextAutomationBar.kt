package com.yaronsha.homeauto.llm

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.example.googlehomeapisampleapp.MainActivity
import com.example.googlehomeapisampleapp.viewmodel.HomeAppViewModel
import kotlinx.coroutines.launch

private const val TAG = "TextAutomationBar"

/** "Open the bedroom blind to 30% at 7:00 on weekdays" -> automation. */
@Composable
fun TextAutomationBar(homeAppVM: HomeAppViewModel) {
  val context = LocalContext.current
  val scope = rememberCoroutineScope()
  var text by remember { mutableStateOf("") }
  var pending by remember { mutableStateOf(false) }

  Row(
    modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    OutlinedTextField(
      value = text,
      onValueChange = { text = it },
      label = { Text("Describe an automation") },
      enabled = !pending,
      modifier = Modifier.weight(1f),
    )
    Button(
      enabled = !pending && text.isNotBlank(),
      onClick = {
        val structure = homeAppVM.selectedStructureVM.value?.structure
        if (structure == null) {
          MainActivity.showError(TAG, "No structure selected")
          return@Button
        }
        scope.launch {
          pending = true
          try {
            val r = TextToAutomation(context, LlmClients.default()).create(structure, text.trim())
            val note = if (r.attempts > 1) " (after retry)" else ""
            if (r.automation.isValid) {
              MainActivity.showInfo(TAG, "Created \"${r.automation.name}\"$note")
              text = ""
            } else {
              MainActivity.showWarning(TAG, "Created but invalid: ${r.automation.validationIssues}")
            }
          } catch (e: Exception) {
            MainActivity.showError(TAG, "Create failed: ${e.message ?: e}")
          } finally {
            pending = false
          }
        }
      },
    ) {
      Text(if (pending) "…" else "Create")
    }
  }
}

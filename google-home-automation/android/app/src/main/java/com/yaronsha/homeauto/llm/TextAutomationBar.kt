package com.yaronsha.homeauto.llm

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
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
  var hebrew by remember { mutableStateOf(true) }
  val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val heard = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
    if (r.resultCode == Activity.RESULT_OK && !heard.isNullOrBlank()) text = listOf(text.trim(), heard).filter { it.isNotEmpty() }.joinToString(" ")
  }

  Column(modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp)) {
    OutlinedTextField(
      value = text,
      onValueChange = { text = it },
      label = { Text("Describe an automation") },
      enabled = !pending,
      minLines = 2,
      modifier = Modifier.fillMaxWidth(),
    )
  Row(
    modifier = Modifier.fillMaxWidth(),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(8.dp),
  ) {
    TextButton(onClick = { hebrew = !hebrew }, enabled = !pending) { Text(if (hebrew) "עב" else "EN") }
    IconButton(
      enabled = !pending,
      onClick = {
        val lang = if (hebrew) "he-IL" else "en-US"
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
          .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
          .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
          .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
          .putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, lang)
        try { speech.launch(intent) } catch (e: Exception) { MainActivity.showError(TAG, "Speech recognition unavailable: ${e.message}") }
      },
    ) { Icon(Icons.Default.Mic, contentDescription = "Speak") }
    Spacer(Modifier.weight(1f))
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
}

package com.yaronsha.homeauto.ui

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuAnchorType
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.example.googlehomeapisampleapp.MainActivity
import com.yaronsha.homeauto.llm.FormFiller
import com.yaronsha.homeauto.llm.LlmClients
import com.yaronsha.homeauto.model.Ramp
import com.yaronsha.homeauto.model.ShutterSchedule
import kotlinx.coroutines.launch
import java.time.LocalTime

private const val TAG = "ScheduleForm"
private val CHANGED = Color(0xFFE08A00)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScheduleForm(ctx: ShutterContext, form: Nav.Form, onDone: (Nav) -> Unit) {
  val original = form.initial
  val editing = form.editId?.let(ctx::automation)
  var s by remember(form) { mutableStateOf(original) }
  var autoNamed by remember(form) { mutableStateOf(form.autoName) }
  var startPct by remember(form) { mutableStateOf(original.startPercent.toString()) }
  var endPct by remember(form) { mutableStateOf(original.endPercent.toString()) }
  var aiFields by remember(form) { mutableStateOf(emptySet<String>()) }
  var picking by remember { mutableStateOf<String?>(null) }
  var busy by remember { mutableStateOf(false) }
  var voice by remember(form) { mutableStateOf<VoiceBanner?>(null) }
  val scroll = rememberScrollState()
  val context = androidx.compose.ui.platform.LocalContext.current
  var hebrew by remember { mutableStateOf(true) }
  val scope = rememberCoroutineScope()

  fun update(field: String, next: ShutterSchedule) {
    var n = next
    if (autoNamed && field != "name") n = n.copy(name = autoName(n, ctx.shutterName(n.deviceIds)))
    s = n
    aiFields = aiFields - field
  }

  /** Accent = set by voice; amber = differs from the saved version (edit only). */
  @Composable
  fun mark(field: String, differs: Boolean): Color? = when {
    field in aiFields -> MaterialTheme.colorScheme.primary
    editing != null && differs -> CHANGED
    else -> null
  }

  val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
    val heard = r.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()
    if (r.resultCode != Activity.RESULT_OK || heard.isNullOrBlank()) return@rememberLauncherForActivityResult
    scope.launch {
      busy = true
      voice = VoiceBanner(heard, working = true)
      scroll.animateScrollTo(0)
      try {
        val patch = FormFiller(LlmClients.default()).fill(heard, s, ctx.shutters)
        var (next, changed) = patch.applyTo(s)
        if (autoNamed && "name" !in changed) next = next.copy(name = autoName(next, ctx.shutterName(next.deviceIds)))
        if ("name" in changed) autoNamed = false
        s = next
        startPct = next.startPercent.toString()
        endPct = next.endPercent.toString()
        aiFields = changed
        voice = VoiceBanner(heard, working = false, changed = changed)
      } catch (e: Exception) {
        voice = VoiceBanner(heard, working = false, error = e.message ?: e.toString())
      } finally {
        busy = false
      }
    }
  }

  val errors = buildList {
    if (startPct.toIntOrNull() !in 0..100) add("Start % must be 0–100")
    if (endPct.toIntOrNull() !in 0..100) add("End % must be 0–100")
    addAll(s.errors())
    val taken = ctx.automations.any { it.name == s.name && it.id.id != form.editId }
    if (taken) add("Another schedule already has this name")
  }

  Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(horizontal = 16.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      IconButton(onClick = { onDone(if (form.editId != null) Nav.Detail(form.editId) else Nav.List) }) {
        Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back")
      }
      Text(if (editing != null) "Edit schedule" else "New schedule", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
      TextButton(onClick = { hebrew = !hebrew }, enabled = !busy) { Text(if (hebrew) "עב" else "EN") }
      FilledTonalIconButton(
        enabled = !busy,
        onClick = {
          val lang = if (hebrew) "he-IL" else "en-US"
          val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            .putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang)
            .putExtra(RecognizerIntent.EXTRA_ONLY_RETURN_LANGUAGE_PREFERENCE, lang)
            .putExtra(RecognizerIntent.EXTRA_PROMPT, if (hebrew) "למשל: בשישי משמונה וחצי עד תשע, עד 44 אחוז" else "e.g. Friday 8:30 to 9:00, up to 44%")
          try { speech.launch(intent) } catch (e: Exception) { MainActivity.showError(TAG, "Speech recognition unavailable") }
        },
      ) {
        if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Icon(Icons.Default.Mic, "Speak")
      }
    }

    voice?.let { VoiceBannerCard(it) }

    MarkedField("Name", s.name, mark("name", s.name != original.name), Modifier.fillMaxWidth()) {
      autoNamed = false
      update("name", s.copy(name = it))
    }
    if (autoNamed) Text("Named automatically", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

    Label("Days", mark("weekdays", s.weekdays != original.weekdays))
    DayDots(s.weekdays, size = 36) { d -> update("weekdays", s.copy(weekdays = if (d in s.weekdays) s.weekdays - d else s.weekdays + d)) }

    if (ctx.shutters.size > 1) {
      var open by remember { mutableStateOf(false) }
      Label("Shutter", mark("shutter", s.deviceIds != original.deviceIds))
      ExposedDropdownMenuBox(expanded = open, onExpandedChange = { open = it }) {
        OutlinedTextField(
          value = ctx.shutterName(s.deviceIds), onValueChange = {}, readOnly = true,
          trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
          modifier = Modifier.fillMaxWidth().menuAnchor(MenuAnchorType.PrimaryNotEditable),
        )
        ExposedDropdownMenu(expanded = open, onDismissRequest = { open = false }) {
          ctx.shutters.forEach { sh ->
            DropdownMenuItem(text = { Text(sh.name + (sh.room?.let { " · $it" } ?: "")) },
              onClick = { open = false; update("shutter", s.copy(deviceIds = listOf(sh.id))) })
          }
        }
      }
    }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 12.dp)) {
      TimeField("Start time", s.start, mark("start", s.start != original.start), Modifier.weight(1f)) { picking = "start" }
      TimeField("End time", s.end, mark("end", s.end != original.end), Modifier.weight(1f)) { picking = "end" }
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 8.dp)) {
      MarkedField("Start %", startPct, mark("startPercent", s.startPercent != original.startPercent), Modifier.weight(1f), numeric = true) {
        startPct = it.filter(Char::isDigit).take(3)
        startPct.toIntOrNull()?.let { v -> update("startPercent", s.copy(startPercent = v)) }
      }
      MarkedField("End %", endPct, mark("endPercent", s.endPercent != original.endPercent), Modifier.weight(1f), numeric = true) {
        endPct = it.filter(Char::isDigit).take(3)
        endPct.toIntOrNull()?.let { v -> update("endPercent", s.copy(endPercent = v)) }
      }
    }

    Label("Every ${s.intervalMinutes} min · ramp", mark("ramp", s.ramp != original.ramp))
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
      listOf(Ramp.EASE_IN to "Gradual (slow start)", Ramp.LINEAR to "Even steps").forEachIndexed { i, (r, label) ->
        SegmentedButton(
          selected = s.ramp == r,
          onClick = { update("ramp", s.copy(ramp = r)) },
          shape = SegmentedButtonDefaults.itemShape(i, 2),
        ) { Text(label) }
      }
    }

    Label("Preview", null)
    val steps = if (s.errors().isEmpty()) s.steps() else emptyList()
    val oldSteps = original.steps()
    steps.forEachIndexed { i, st ->
      val last = i == steps.lastIndex
      val differs = editing != null && oldSteps.getOrNull(i) != st
      Row(Modifier.padding(vertical = 1.dp)) {
        Text(st.at.toString(), fontFamily = FontFamily.Monospace, modifier = Modifier.width(60.dp),
          color = if (last) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified)
        Text("${st.percent}%" + if (last) "  (fixed)" else "", fontFamily = FontFamily.Monospace,
          fontWeight = if (differs) FontWeight.Bold else FontWeight.Normal,
          fontStyle = if (last) FontStyle.Italic else FontStyle.Normal,
          color = if (differs) CHANGED else if (last) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified)
      }
    }
    errors.forEach { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }

    if (editing != null) {
      Text("Saving updates this automation in Google Home.", style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
      OutlinedButton(onClick = { onDone(if (form.editId != null) Nav.Detail(form.editId) else Nav.List) }, modifier = Modifier.weight(1f)) { Text("Cancel") }
      Button(
        enabled = !busy && errors.isEmpty(),
        modifier = Modifier.weight(1f),
        onClick = {
          scope.launch {
            busy = true
            try {
              val saved = if (editing != null) ctx.repo.update(editing, ctx.devices, s) else ctx.repo.create(ctx.devices, s)
              android.widget.Toast.makeText(context, "Saved \"${saved.name}\"", android.widget.Toast.LENGTH_LONG).show()
              onDone(Nav.Detail(saved.id.id))
            } catch (e: Exception) {
              MainActivity.showError(TAG, "Save failed: ${e.message}")
            } finally {
              busy = false
            }
          }
        },
      ) { Text(if (editing != null) "Save changes" else "Save") }
    }
  }

  picking?.let { which ->
    val cur = if (which == "start") s.start else s.end
    val state = rememberTimePickerState(cur.hour, cur.minute, is24Hour = true)
    AlertDialog(
      onDismissRequest = { picking = null },
      confirmButton = {
        TextButton(onClick = {
          val t = LocalTime.of(state.hour, state.minute)
          update(which, if (which == "start") s.copy(start = t) else s.copy(end = t))
          picking = null
        }) { Text("OK") }
      },
      dismissButton = { TextButton(onClick = { picking = null }) { Text("Cancel") } },
      text = { TimePicker(state) },
    )
  }
}

@Composable
private fun Label(text: String, mark: Color?) {
  Text(text, style = MaterialTheme.typography.labelLarge, color = mark ?: MaterialTheme.colorScheme.onSurfaceVariant,
    modifier = Modifier.padding(top = 14.dp, bottom = 6.dp))
}

@Composable
private fun MarkedField(
  label: String, value: String, mark: Color?, modifier: Modifier, numeric: Boolean = false, onChange: (String) -> Unit,
) {
  OutlinedTextField(
    value = value, onValueChange = onChange, label = { Text(label) }, singleLine = true, modifier = modifier,
    keyboardOptions = if (numeric) KeyboardOptions(keyboardType = KeyboardType.Number) else KeyboardOptions.Default,
    colors = if (mark != null) OutlinedTextFieldDefaults.colors(
      unfocusedBorderColor = mark, focusedBorderColor = mark, unfocusedLabelColor = mark, focusedLabelColor = mark,
    ) else OutlinedTextFieldDefaults.colors(),
  )
}

@Composable
private fun TimeField(label: String, t: LocalTime, mark: Color?, modifier: Modifier, onClick: () -> Unit) {
  Box(modifier) {
    MarkedField(label, t.toString(), mark, Modifier.fillMaxWidth()) {}
    Box(Modifier.matchParentSize().clickable(onClick = onClick))
  }
}

private val FIELD_NAMES = mapOf(
  "name" to "name", "weekdays" to "days", "start" to "start time", "end" to "end time",
  "startPercent" to "start %", "endPercent" to "end %", "ramp" to "ramp", "shutter" to "shutter",
)

data class VoiceBanner(val heard: String, val working: Boolean, val changed: Set<String> = emptySet(), val error: String? = null)

@Composable
private fun VoiceBannerCard(v: VoiceBanner) {
  androidx.compose.material3.Card(
    colors = androidx.compose.material3.CardDefaults.cardColors(
      containerColor = if (v.error != null) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.primaryContainer),
    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
  ) {
    Column(Modifier.padding(12.dp)) {
      Text("“${v.heard}”", fontWeight = FontWeight.SemiBold)
      when {
        v.working -> Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
          CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
          Text("  Understanding…")
        }
        v.error != null -> Text("Couldn't fill the form: ${v.error}", modifier = Modifier.padding(top = 4.dp))
        v.changed.isEmpty() -> Text("Nothing to change in the form.", modifier = Modifier.padding(top = 4.dp))
        else -> Text("Filled: ${v.changed.joinToString(", ") { FIELD_NAMES[it] ?: it }}. Highlighted below. Check, then Save.",
          modifier = Modifier.padding(top = 4.dp))
      }
    }
  }
}

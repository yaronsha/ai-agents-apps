package com.yaronsha.homeauto.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.example.googlehomeapisampleapp.MainActivity
import com.google.home.automation.Automation
import kotlinx.coroutines.launch

private const val TAG = "ScheduleDetail"

@Composable
fun ScheduleDetail(ctx: ShutterContext, a: Automation, onNavigate: (Nav) -> Unit) {
  val s = ctx.schedules[a.id.id]
  val context = androidx.compose.ui.platform.LocalContext.current
  val scope = rememberCoroutineScope()
  var confirmDelete by remember { mutableStateOf(false) }
  var confirmStop by remember { mutableStateOf(false) }
  var busy by remember { mutableStateOf(false) }

  Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
    Row(verticalAlignment = Alignment.CenterVertically) {
      IconButton(onClick = { onNavigate(Nav.List) }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
      Text(a.name, style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
    }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
      Text(if (a.isActive) "On" else "Off", modifier = Modifier.weight(1f))
      Switch(
        checked = a.isActive,
        enabled = !busy,
        onCheckedChange = { on ->
          scope.launch {
            busy = true
            try { ctx.repo.setActive(a, on) } catch (e: Exception) { MainActivity.showError(TAG, "Couldn't change: ${e.message}") }
            busy = false
          }
        },
      )
    }
    if (!a.isValid) Text("Google Home reports this automation as invalid.", color = MaterialTheme.colorScheme.error)

    if (s == null) {
      Text("This automation wasn't made with this app's form, so it can't be shown step by step or edited.",
        modifier = Modifier.padding(vertical = 12.dp))
    } else {
      val shutter = ctx.shutters.firstOrNull { it.id in s.deviceIds }
      Text(ctx.shutterName(s.deviceIds) + (shutter?.room?.let { " · $it" } ?: ""),
        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
      Row(Modifier.padding(vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
        DayDots(s.weekdays)
        Text("  ${daysLabel(s.weekdays)}", style = MaterialTheme.typography.bodyMedium)
      }
      val steps = ctx.steps[a.id.id] ?: s.steps()
      steps.forEachIndexed { i, st ->
        val last = i == steps.lastIndex
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
          Text(st.at.toString(), fontFamily = FontFamily.Monospace, modifier = Modifier.width(56.dp),
            fontStyle = if (last) FontStyle.Italic else FontStyle.Normal)
          Box(Modifier.weight(1f).height(10.dp).clip(RoundedCornerShape(5.dp)).background(MaterialTheme.colorScheme.surfaceVariant)) {
            Box(Modifier.fillMaxWidth(maxOf(st.percent, 1) / 100f).height(10.dp).clip(RoundedCornerShape(5.dp))
              .background(MaterialTheme.colorScheme.primary.copy(alpha = if (last) 0.35f else 0.85f)))
          }
          Text("${st.percent}%", textAlign = TextAlign.End, fontWeight = FontWeight.SemiBold, modifier = Modifier.width(52.dp))
        }
        HorizontalDivider()
      }
      Text("${steps.size} steps · every ${s.intervalMinutes} min · ${if (s.ramp.name == "EASE_IN") "gradual" else "even"} ramp · last step fixed",
        style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(vertical = 8.dp))
      Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
        Button(onClick = { onNavigate(Nav.Form(a.id.id, s, autoName = false)) }, modifier = Modifier.weight(1f)) { Text("Edit") }
        OutlinedButton(onClick = { onNavigate(duplicateOf(ctx, s)) }, modifier = Modifier.weight(1f)) { Text("Duplicate") }
      }
    }
    OutlinedButton(
      onClick = { confirmStop = true },
      enabled = !busy,
      modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
    ) { Text("Stop now") }
    OutlinedButton(
      onClick = { confirmDelete = true },
      enabled = !busy,
      colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
      modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
    ) { Text("Delete") }
  }

  if (confirmStop) {
    fun stop(disable: Boolean) {
      confirmStop = false
      scope.launch {
        busy = true
        try {
          if (disable) {
            // Stop first, but don't fail if nothing was running. setActive also stops and retries if a run is still live.
            try { ctx.repo.stop(a) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { }
            // Always call it: `a` is a snapshot and may be stale, and turning off is idempotent.
            ctx.repo.setActive(a, false)
          } else {
            ctx.repo.stop(a)
          }
          android.widget.Toast.makeText(context, if (disable) "Stopped and turned off" else "Stopped", android.widget.Toast.LENGTH_SHORT).show()
        } catch (e: Exception) {
          MainActivity.showError(TAG, "Couldn't stop: ${e.message}")
        }
        busy = false
      }
    }
    AlertDialog(
      onDismissRequest = { confirmStop = false },
      title = { Text("Stop \"${a.name}\"?") },
      text = { Text("The shutter stays where it is now. \"Stop\" ends only today's run; \"Stop and turn off\" also keeps it from running again until you turn it back on.") },
      confirmButton = {
        Row {
          TextButton(onClick = { stop(disable = false) }) { Text("Stop") }
          TextButton(onClick = { stop(disable = true) }) { Text("Stop and turn off") }
        }
      },
      dismissButton = { TextButton(onClick = { confirmStop = false }) { Text("Cancel") } },
    )
  }

  if (confirmDelete) {
    AlertDialog(
      onDismissRequest = { confirmDelete = false },
      title = { Text("Delete \"${a.name}\"?") },
      text = { Text("It stops running and is removed from Google Home. This can't be undone.") },
      confirmButton = {
        TextButton(onClick = {
          confirmDelete = false
          scope.launch {
            busy = true
            try {
              ctx.repo.delete(a)
              android.widget.Toast.makeText(context, "Deleted \"${a.name}\"", android.widget.Toast.LENGTH_SHORT).show()
              onNavigate(Nav.List)
            } catch (e: Exception) {
              MainActivity.showError(TAG, "Delete failed: ${e.message}")
            }
            busy = false
          }
        }) { Text("Delete", color = MaterialTheme.colorScheme.error) }
      },
      dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Cancel") } },
    )
  }
}

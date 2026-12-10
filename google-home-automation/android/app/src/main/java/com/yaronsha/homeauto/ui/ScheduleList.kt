package com.yaronsha.homeauto.ui

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Card
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.yaronsha.homeauto.model.Ramp
import com.yaronsha.homeauto.model.ShutterSchedule
import com.yaronsha.homeauto.model.Weekday
import java.time.LocalTime

private val WEEKDAYS = setOf(Weekday.SUN, Weekday.MON, Weekday.TUE, Weekday.WED, Weekday.THU)
private val WEEKEND = setOf(Weekday.FRI, Weekday.SAT)

fun daysLabel(days: Set<Weekday>): String = when {
  days.size == 7 -> "Every day"
  days == WEEKDAYS -> "Sun–Thu"
  days == WEEKEND -> "Fri–Sat"
  else -> days.sortedBy { it.ordinal }.joinToString(", ") { it.name.lowercase().replaceFirstChar(Char::uppercase) }
}

fun summaryLine(steps: List<ShutterSchedule.Step>): String {
  val fin = steps.last()
  val first = steps.first()
  val end = steps[maxOf(steps.size - 2, 0)]
  return "${first.at} → ${end.at} · ${first.percent}% → ${end.percent}% · ${fin.percent}% at ${fin.at}"
}

fun autoName(s: ShutterSchedule, shutterName: String) = "$shutterName ${daysLabel(s.weekdays)} ${s.start}–${s.end}"

fun defaultSchedule(ctx: ShutterContext): ShutterSchedule {
  val s = ShutterSchedule(
    name = "", deviceIds = listOfNotNull(ctx.shutters.firstOrNull()?.id), weekdays = WEEKDAYS,
    start = LocalTime.of(8, 0), end = LocalTime.of(8, 30), endPercent = 55, ramp = Ramp.EASE_IN,
  )
  return s.copy(name = autoName(s, ctx.shutterName(s.deviceIds)))
}

@Composable
fun DayDots(days: Set<Weekday>, size: Int = 24, onToggle: ((Weekday) -> Unit)? = null) {
  Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    Weekday.entries.forEach { d ->
      val on = d in days
      val c = if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
      Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier.size(size.dp).clip(CircleShape)
          .then(if (on) Modifier.background(MaterialTheme.colorScheme.primaryContainer) else Modifier)
          .border(1.dp, c, CircleShape)
          .then(if (onToggle != null) Modifier.clickable { onToggle(d) } else Modifier),
      ) {
        Text(d.name.take(1), fontSize = (size * 0.45).sp, color = c, fontWeight = if (on) FontWeight.Bold else FontWeight.Normal)
      }
    }
  }
}

@Composable
fun RampBars(steps: List<ShutterSchedule.Step>, height: Int = 36) {
  Row(
    modifier = Modifier.fillMaxWidth().height(height.dp),
    horizontalArrangement = Arrangement.spacedBy(3.dp),
    verticalAlignment = Alignment.Bottom,
  ) {
    steps.forEachIndexed { i, st ->
      val last = i == steps.lastIndex
      Box(
        Modifier.weight(1f).fillMaxHeight(maxOf(st.percent, 3) / 100f)
          .clip(RoundedCornerShape(topStart = 2.dp, topEnd = 2.dp))
          .background(MaterialTheme.colorScheme.primary.copy(alpha = if (last) 0.3f else 0.8f))
      )
    }
  }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun ScheduleList(ctx: ShutterContext, onOpen: (String) -> Unit, onNew: (Nav) -> Unit) {
  Box(Modifier.fillMaxSize()) {
    if (ctx.automations.isEmpty()) {
      Text(
        "No schedules yet.\nTap + New to create one.",
        textAlign = TextAlign.Center,
        modifier = Modifier.align(Alignment.Center),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
      )
    }
    LazyColumn(
      modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
      verticalArrangement = Arrangement.spacedBy(10.dp),
      contentPadding = androidx.compose.foundation.layout.PaddingValues(top = 8.dp, bottom = 96.dp),
    ) {
      items(ctx.automations, key = { it.id.id }) { a ->
        val s = ctx.schedules[a.id.id]
        Card(
          modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).combinedClickable(
            onClick = { onOpen(a.id.id) },
            onLongClick = { s?.let { onNew(duplicateOf(ctx, it)) } },
          ),
        ) {
          Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
              Text(a.name, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
              if (!a.isActive) Text("Off", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.labelMedium)
            }
            if (s == null) {
              Text("Not made with this app's form. Tap to view or delete.", style = MaterialTheme.typography.bodySmall)
            } else {
              DayDots(s.weekdays, size = 22)
              val st = ctx.steps[a.id.id] ?: s.steps()
              Text(summaryLine(st), style = MaterialTheme.typography.bodyMedium)
              RampBars(st)
            }
          }
        }
      }
      item {
        Text(
          "Tap to view · long-press to duplicate",
          style = MaterialTheme.typography.bodySmall,
          color = MaterialTheme.colorScheme.onSurfaceVariant,
          textAlign = TextAlign.Center,
          modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
        )
      }
    }
    ExtendedFloatingActionButton(
      onClick = { onNew(Nav.Form(null, defaultSchedule(ctx), autoName = true)) },
      icon = { Icon(Icons.Default.Add, contentDescription = null) },
      text = { Text("New") },
      modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
    )
  }
}

fun duplicateOf(ctx: ShutterContext, s: ShutterSchedule): Nav.Form =
  Nav.Form(null, s.copy(name = autoName(s, ctx.shutterName(s.deviceIds))), autoName = true)

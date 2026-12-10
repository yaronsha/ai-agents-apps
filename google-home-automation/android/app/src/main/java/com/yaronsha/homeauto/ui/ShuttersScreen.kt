package com.yaronsha.homeauto.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountCircle
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import android.content.Intent
import androidx.core.net.toUri
import com.example.googlehomeapisampleapp.view.shared.TabbedMenuView
import com.example.googlehomeapisampleapp.viewmodel.HomeAppViewModel
import com.google.home.HomeDevice
import com.google.home.automation.Automation
import com.google.home.matter.standard.WindowCoveringDevice
import com.yaronsha.homeauto.ShutterRepository
import com.yaronsha.homeauto.SpecStore
import com.yaronsha.homeauto.llm.ShutterOption
import com.yaronsha.homeauto.model.ShutterSchedule

/** Screen state inside the Shutters tab. */
sealed interface Nav {
  data object List : Nav
  data class Detail(val id: String) : Nav
  /** [editId] null = create (new or duplicate). */
  data class Form(val editId: String?, val initial: ShutterSchedule, val autoName: Boolean) : Nav
}

/** Everything a screen needs about the selected structure. */
class ShutterContext(
  val repo: ShutterRepository,
  val devices: Set<HomeDevice>,
  val shutters: List<ShutterOption>,
  val automations: List<Automation>,
  val schedules: Map<String, ShutterSchedule?>,
  /** Steps as stored in Google Home, per automation id. */
  val steps: Map<String, List<ShutterSchedule.Step>>,
) {
  fun shutterName(ids: List<String>) = ids.joinToString(", ") { id -> shutters.firstOrNull { it.id == id }?.name ?: "Unknown shutter" }
  fun automation(id: String) = automations.firstOrNull { it.id.id == id }
}

/** The sample app mixes a dark color scheme with light surfaces; force a consistent light scheme here. */
@Composable
fun ShuttersScreen(homeAppVM: HomeAppViewModel) {
  MaterialTheme(colorScheme = androidx.compose.material3.lightColorScheme()) {
    androidx.compose.material3.Surface(color = MaterialTheme.colorScheme.background) { ShuttersContent(homeAppVM) }
  }
}

@Composable
private fun ShuttersContent(homeAppVM: HomeAppViewModel) {
  val context = LocalContext.current
  val structureVM = homeAppVM.selectedStructureVM.collectAsState().value
  var nav by remember { mutableStateOf<Nav>(Nav.List) }
  BackHandler(enabled = nav != Nav.List) { nav = Nav.List }

  Column(modifier = Modifier.fillMaxHeight()) {
    TopBar(homeAppVM, structureVM?.name ?: "Loading…")
    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
      val structure = structureVM?.structure
      if (structure == null) {
        Text("Loading home…", modifier = Modifier.padding(24.dp))
      } else {
        val store = remember { SpecStore(context) }
        val repo = remember(structure) { ShutterRepository(structure, store) }
        val automations by remember(structure) { structure.automations() }.collectAsState(initial = emptySet())
        val devices by remember(structure) { structure.devices() }.collectAsState(initial = emptySet<HomeDevice>())
        val rooms by remember(structure) { structure.rooms() }.collectAsState(initial = emptySet())
        val schedules = remember(structure) { mutableStateMapOf<String, ShutterSchedule?>() }
        val stepsById = remember(structure) { mutableStateMapOf<String, List<ShutterSchedule.Step>>() }
        LaunchedEffect(automations) {
          automations.forEach { a ->
            val spec = store.load(a)
            if (spec == null) android.util.Log.i("HomeAuto", "no saved spec for ${a.id.id} \"${a.name}\"")
            schedules[a.id.id] = spec?.let(ShutterSchedule::fromSpec)
            spec?.let { stepsById[a.id.id] = ShutterSchedule.stepsOf(it) }
          }
        }
        val roomNames = rooms.associate { it.id to it.name }
        val shutters = devices.filter { it.has(WindowCoveringDevice) }
          .map { ShutterOption(it.id.id, it.name, it.roomId?.let(roomNames::get)) }
          .sortedBy { it.name }
        val ctx = ShutterContext(repo, devices, shutters, automations.sortedBy { it.name }, schedules, stepsById)

        when (val n = nav) {
          Nav.List -> ScheduleList(ctx, onOpen = { nav = Nav.Detail(it) }, onNew = { nav = it })
          is Nav.Detail -> {
            val a = ctx.automation(n.id)
            if (a != null) {
              ScheduleDetail(ctx, a, onNavigate = { nav = it })
            } else {
              // Just saved: the automations flow may not have emitted it yet. Give up after a few seconds.
              Text("Loading…", modifier = Modifier.padding(24.dp))
              LaunchedEffect(n.id) {
                kotlinx.coroutines.delay(5_000)
                if (nav == n) nav = Nav.List
              }
            }
          }
          is Nav.Form -> ScheduleForm(ctx, n, onDone = { nav = it })
        }
      }
    }
    TabbedMenuView(homeAppVM)
  }
}

@Composable
private fun TopBar(homeAppVM: HomeAppViewModel, homeName: String) {
  val context = LocalContext.current
  var menu by remember { mutableStateOf(false) }
  var homes by remember { mutableStateOf(false) }
  val structureVMs = homeAppVM.structureVMs.collectAsState().value
  Row(
    modifier = Modifier.fillMaxWidth().padding(start = 16.dp, end = 4.dp, top = 8.dp, bottom = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
  ) {
    Column(modifier = Modifier.weight(1f)) {
      Text("Shutters", style = MaterialTheme.typography.headlineSmall)
      if (structureVMs.size > 1) {
        TextButton(onClick = { homes = true }, contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
          Text("$homeName ▾", style = MaterialTheme.typography.bodySmall)
        }
        DropdownMenu(expanded = homes, onDismissRequest = { homes = false }) {
          structureVMs.forEach { s ->
            DropdownMenuItem(text = { Text(s.name) }, onClick = { homeAppVM.setSelectedStructure(s); homes = false })
          }
        }
      } else {
        Text(homeName, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
      }
    }
    IconButton(onClick = { homeAppVM.homeApp.permissionsManager.requestPermissions(isForceRefresh = true) }) {
      Icon(Icons.Default.AccountCircle, contentDescription = "Permissions", tint = MaterialTheme.colorScheme.primary)
    }
    Box {
      IconButton(onClick = { menu = true }) { Icon(Icons.Default.MoreVert, contentDescription = "Menu") }
      DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
        DropdownMenuItem(text = { Text("Google sign-in") }, onClick = { menu = false; homeAppVM.signInWithGoogleAccount(context) })
        DropdownMenuItem(text = { Text("Revoke permissions") }, onClick = {
          menu = false
          homeAppVM.homeApp.context.startActivity(
            Intent(Intent.ACTION_VIEW, "https://myaccount.google.com/connections".toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
        })
      }
    }
  }
}

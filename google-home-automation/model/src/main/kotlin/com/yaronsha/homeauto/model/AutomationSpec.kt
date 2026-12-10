package com.yaronsha.homeauto.model

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import java.time.Duration
import java.time.LocalTime

/**
 * Mirrors schema/automation.schema.json (version 1).
 * Polymorphism uses the JSON "type" field (kotlinx default class discriminator).
 */
@Serializable
data class AutomationSpec(
    val version: Int = 1,
    val metadata: Metadata,
    val starters: List<Starter>,
    val conditions: List<Condition> = emptyList(),
    val suppressFor: String? = null,
    val actions: List<Action>,
) {
    companion object {
        @OptIn(ExperimentalSerializationApi::class)
        val json = Json {
            ignoreUnknownKeys = false   // reject LLM hallucinated fields
            explicitNulls = false
            encodeDefaults = true
        }

        fun parse(text: String): AutomationSpec = json.decodeFromString(serializer(), text)
    }

    fun toJson(): String = json.encodeToString(serializer(), this)
}

@Serializable
data class Metadata(val name: String, val description: String? = null)

enum class Weekday(val quartz: Int) { SUN(1), MON(2), TUE(3), WED(4), THU(5), FRI(6), SAT(7) }

enum class SolarEvent { @SerialName("sunrise") SUNRISE, @SerialName("sunset") SUNSET }

enum class Comparison {
    @SerialName("eq") EQ, @SerialName("ne") NE,
    @SerialName("gt") GT, @SerialName("gte") GTE,
    @SerialName("lt") LT, @SerialName("lte") LTE,
}

/** Readable state in user units; the translator owns the mapping to Matter attributes. */
enum class StateAttribute(val isBoolean: Boolean) {
    @SerialName("OnOff.onOff") ON_OFF(true),
    @SerialName("BooleanState.stateValue") BOOLEAN_STATE(true),
    @SerialName("OccupancySensing.occupied") OCCUPIED(true),
    @SerialName("LevelControl.brightnessPercent") BRIGHTNESS_PERCENT(false),
    @SerialName("WindowCovering.openPercent") OPEN_PERCENT(false),
    @SerialName("TemperatureMeasurement.celsius") TEMPERATURE_CELSIUS(false),
}

// ---------- Starters ----------

@Serializable
sealed interface Starter

@Serializable @SerialName("time.schedule")
data class TimeScheduleStarter(
    val at: String,                       // "HH:MM"
    val weekdays: List<Weekday>? = null,
) : Starter

@Serializable @SerialName("time.solar")
data class SolarScheduleStarter(
    val event: SolarEvent,
    val offset: String? = null,           // "-PT15M"
    val weekdays: List<Weekday>? = null,
) : Starter

@Serializable @SerialName("device.state")
data class DeviceStateStarter(
    val device: String,
    val attribute: StateAttribute,
    val op: Comparison,
    val value: JsonPrimitive,             // boolean or number
    @SerialName("for") val forDuration: String? = null,
) : Starter

@Serializable @SerialName("manual")
data object ManualStarter : Starter

// ---------- Conditions ----------

@Serializable
sealed interface Condition

@Serializable @SerialName("device.state")
data class DeviceStateCondition(
    val device: String,
    val attribute: StateAttribute,
    val op: Comparison,
    val value: JsonPrimitive,
    @SerialName("for") val forDuration: String? = null,
) : Condition

/** after/before: "HH:MM" | "sunrise" | "sunset". */
@Serializable @SerialName("time.between")
data class TimeBetweenCondition(val after: String, val before: String) : Condition

@Serializable @SerialName("and")
data class AndCondition(val conditions: List<Condition>) : Condition

@Serializable @SerialName("or")
data class OrCondition(val conditions: List<Condition>) : Condition

@Serializable @SerialName("not")
data class NotCondition(val condition: Condition) : Condition

// ---------- Actions ----------

@Serializable
sealed interface Action

/** Actions that target devices. Translator emits parallel { } when devices.size > 1. */
sealed interface DeviceCommand : Action { val devices: List<String> }

@Serializable @SerialName("device.command.OnOff")
data class OnOffCommand(override val devices: List<String>, val on: Boolean) : DeviceCommand

@Serializable @SerialName("device.command.Toggle")
data class ToggleCommand(override val devices: List<String>) : DeviceCommand

@Serializable @SerialName("device.command.Brightness")
data class BrightnessCommand(override val devices: List<String>, val brightnessPercent: Int) : DeviceCommand

@Serializable @SerialName("device.command.ColorTemperature")
data class ColorTemperatureCommand(override val devices: List<String>, val kelvin: Int) : DeviceCommand

@Serializable @SerialName("device.command.OpenClose")
data class OpenCloseCommand(override val devices: List<String>, val openPercent: Int) : DeviceCommand {
    /** Matter WindowCovering: 0 = fully open, 10000 = fully closed. */
    val liftPercent100ths: Int get() = (100 - openPercent) * 100
}

@Serializable @SerialName("device.command.StopMotion")
data class StopMotionCommand(override val devices: List<String>) : DeviceCommand

@Serializable @SerialName("time.delay")
data class DelayAction(@SerialName("for") val forDuration: String) : Action

@Serializable @SerialName("home.notification")
data class NotificationAction(val title: String, val body: String? = null) : Action

@Serializable @SerialName("assistant.broadcast")
data class BroadcastAction(val message: String, val devices: List<String>? = null) : Action

@Serializable @SerialName("parallel")
data class ParallelAction(val actions: List<Action>) : Action

// ---------- Helpers used by the translator ----------

fun String.toDuration(): Duration = Duration.parse(this)

fun String.toLocalTime(): LocalTime = LocalTime.parse(this)   // "HH:MM"

/** Quartz cron for Time.RecurringClockTimeScheduledEvent: "s m h ? * DOW *". */
fun TimeScheduleStarter.cron(): String {
    val t = at.toLocalTime()
    val dow = requireNotNull(weekdays).sortedBy { it.quartz }.joinToString(",") { it.quartz.toString() }
    return "0 ${t.minute} ${t.hour} ? * $dow *"
}

/** Quartz cron for Time.RecurringSolarTimeScheduledEvent (no s/m/h fields): "? * DOW *". */
fun SolarScheduleStarter.cron(): String =
    "? * " + requireNotNull(weekdays).sortedBy { it.quartz }.joinToString(",") { it.quartz.toString() } + " *"

/** Every device id the spec references; validate against Discovery before translating. */
fun AutomationSpec.referencedDeviceIds(): Set<String> = buildSet {
    starters.filterIsInstance<DeviceStateStarter>().forEach { add(it.device) }
    fun walk(c: Condition) {
        when (c) {
            is DeviceStateCondition -> add(c.device)
            is AndCondition -> c.conditions.forEach(::walk)
            is OrCondition -> c.conditions.forEach(::walk)
            is NotCondition -> walk(c.condition)
            is TimeBetweenCondition -> Unit
        }
    }
    conditions.forEach(::walk)
    fun walk(a: Action) {
        when (a) {
            is DeviceCommand -> addAll(a.devices)
            is BroadcastAction -> a.devices?.let(::addAll)
            is ParallelAction -> a.actions.forEach(::walk)
            is DelayAction, is NotificationAction -> Unit
        }
    }
    actions.forEach(::walk)
}

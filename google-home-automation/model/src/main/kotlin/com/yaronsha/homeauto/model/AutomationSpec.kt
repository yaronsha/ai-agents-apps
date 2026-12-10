package com.yaronsha.homeauto.model

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Duration
import java.time.LocalTime

/** Mirrors schema/automation.schema.json (version 1). Polymorphism uses the JSON "type" field. */
@Serializable
data class AutomationSpec(
    val version: Int = 1,
    val metadata: Metadata,
    val starter: TimeScheduleStarter,
    val actions: List<Action>,
) {
    companion object {
        @OptIn(ExperimentalSerializationApi::class)
        val json = Json {
            ignoreUnknownKeys = false   // reject fields the LLM made up
            explicitNulls = false
            encodeDefaults = true
        }

        fun parse(text: String): AutomationSpec = json.decodeFromString(serializer(), text)
    }

    fun toJson(): String = json.encodeToString(serializer(), this)

    fun referencedDeviceIds(): Set<String> =
        actions.filterIsInstance<OpenCloseCommand>().flatMapTo(mutableSetOf()) { it.devices }
}

@Serializable
data class Metadata(val name: String, val description: String? = null)

enum class Weekday(val quartz: Int) { SUN(1), MON(2), TUE(3), WED(4), THU(5), FRI(6), SAT(7) }

@Serializable
data class TimeScheduleStarter(
    val type: String = "time.schedule",
    val at: String,                       // "HH:MM"
    val weekdays: List<Weekday>? = null,  // null = every day
) {
    val localTime: LocalTime get() = LocalTime.parse(at)

    /** Quartz cron for Time.RecurringClockTimeScheduledEvent: "s m h ? * DOW *". */
    fun cron(): String {
        val dow = requireNotNull(weekdays).sortedBy { it.quartz }.joinToString(",") { it.quartz.toString() }
        return "0 ${localTime.minute} ${localTime.hour} ? * $dow *"
    }
}

@Serializable
sealed interface Action

@Serializable @SerialName("device.command.OpenClose")
data class OpenCloseCommand(val devices: List<String>, val openPercent: Int) : Action {
    /** Matter WindowCovering: 0 = fully open, 10000 = fully closed. */
    val liftPercent100ths: Int get() = (100 - openPercent) * 100
}

@Serializable @SerialName("time.delay")
data class DelayAction(@SerialName("for") val forDuration: String) : Action {
    val duration: Duration get() = Duration.parse(forDuration)
}

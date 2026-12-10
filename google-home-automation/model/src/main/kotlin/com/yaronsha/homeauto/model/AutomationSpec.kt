package com.yaronsha.homeauto.model

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.Duration
import java.time.LocalTime
import java.time.format.DateTimeParseException

/**
 * Mirrors schema/automation.schema.json (version 1). Polymorphism uses the JSON "type" field.
 * LLM output is untrusted: every class validates in init, so parse() fails fast with a
 * message that can be sent back to the LLM for a retry.
 */
@Serializable
data class AutomationSpec(
    val version: Int = 1,
    val metadata: Metadata,
    val starter: TimeScheduleStarter,
    val actions: List<Action>,
) {
    init {
        require(version == 1) { "version must be 1" }
        require(actions.any { it is OpenCloseCommand }) { "actions must include at least one device.command.OpenClose" }
    }

    companion object {
        @OptIn(ExperimentalSerializationApi::class)
        val json = Json {
            ignoreUnknownKeys = false   // reject fields the LLM made up
            explicitNulls = false
            encodeDefaults = true
        }

        /** Throws SerializationException or IllegalArgumentException with a readable message. */
        fun parse(text: String): AutomationSpec = json.decodeFromString(serializer(), text)
    }

    fun toJson(): String = json.encodeToString(serializer(), this)

    fun referencedDeviceIds(): Set<String> =
        actions.filterIsInstance<OpenCloseCommand>().flatMapTo(mutableSetOf()) { it.devices }
}

@Serializable
data class Metadata(val name: String, val description: String? = null) {
    init {
        require(name.isNotBlank() && name.length <= 100) { "metadata.name must be 1-100 chars" }
        require((description?.length ?: 0) <= 1000) { "metadata.description must be <= 1000 chars" }
    }
}

/** Order = Quartz order (SUN first); names are emitted as-is in cron. */
enum class Weekday { SUN, MON, TUE, WED, THU, FRI, SAT }

private val HH_MM = Regex("^([01]\\d|2[0-3]):[0-5]\\d$")

@Serializable
data class TimeScheduleStarter(
    val type: String = "time.schedule",
    val at: String,                       // "HH:MM"
    val weekdays: List<Weekday>? = null,  // null/empty/all 7 = every day
) {
    init {
        require(type == "time.schedule") { "starter.type must be time.schedule" }
        require(HH_MM.matches(at)) { "starter.at must be HH:MM (24h), got '$at'" }
        require(weekdays == null || weekdays.toSet().size == weekdays.size) { "starter.weekdays has duplicates" }
    }

    val localTime: LocalTime get() = LocalTime.parse(at)

    /**
     * Quartz cron for Time.RecurringClockTimeScheduledEvent ("0 0 8 ? * SUN,MON,TUE,THU *"),
     * or null when it runs every day -> use Time.ScheduledTimeEvent.clockTime(localTime).
     */
    fun cronOrNull(): String? {
        val days = weekdays.orEmpty().distinct()
        if (days.isEmpty() || days.size == 7) return null
        return "0 ${localTime.minute} ${localTime.hour} ? * ${days.sortedBy { it.ordinal }.joinToString(",")} *"
    }
}

@Serializable
sealed interface Action

/**
 * openPercent: 0 = closed, 100 = fully open. Trait-specific conversion lives in the translator:
 * Google OpenClose takes it as-is; Matter WindowCovering lift is inverted (0 = open).
 */
@Serializable @SerialName("device.command.OpenClose")
data class OpenCloseCommand(val devices: List<String>, val openPercent: Int) : Action {
    init {
        require(openPercent in 0..100) { "openPercent must be 0-100, got $openPercent" }
        require(devices.isNotEmpty()) { "devices must not be empty" }
        require(devices.all { it.isNotBlank() }) { "device ids must not be blank" }
        require(devices.toSet().size == devices.size) { "devices has duplicates" }
    }
}

private val ISO_DURATION = Regex("^PT(\\d+H)?(\\d+M)?(\\d+S)?$")

@Serializable @SerialName("time.delay")
data class DelayAction(@SerialName("for") val forDuration: String) : Action {
    init {
        require(forDuration.length >= 3 && ISO_DURATION.matches(forDuration)) {
            "time.delay.for must be ISO-8601 like PT5M, got '$forDuration'"
        }
        val d = try { Duration.parse(forDuration) } catch (e: DateTimeParseException) {
            throw IllegalArgumentException("time.delay.for is not a valid duration: '$forDuration'")
        }
        require(!d.isZero && !d.isNegative) { "time.delay.for must be > 0" }
    }

    val duration: Duration get() = Duration.parse(forDuration)
}

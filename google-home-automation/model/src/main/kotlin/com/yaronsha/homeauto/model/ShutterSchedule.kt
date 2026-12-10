package com.yaronsha.homeauto.model

import java.time.Duration
import java.time.LocalTime
import kotlin.math.abs
import kotlin.math.roundToInt

enum class Ramp { EASE_IN, LINEAR }

/**
 * What the user edits: a shutter ramp from [start] to [end]/[endPercent] every
 * [intervalMinutes], then a fixed [finalPercent] one interval after [end].
 * Compiles to an [AutomationSpec]; [fromSpec] reverses it for editing.
 */
data class ShutterSchedule(
    val name: String,
    val deviceIds: List<String>,
    val weekdays: Set<Weekday>,
    val start: LocalTime,
    val end: LocalTime,
    val endPercent: Int,
    val ramp: Ramp = Ramp.EASE_IN,
    val intervalMinutes: Int = 5,
    val finalPercent: Int = 100,
) {
    data class Step(val at: LocalTime, val percent: Int)

    /**
     * Calculated, not entered: the first step is already one increment open.
     * Step i at minute m gets endPercent * f((m + interval) / (total + interval)).
     */
    val startPercent: Int get() = steps().first().percent

    /** Human-readable problems; empty = valid. */
    fun errors(): List<String> = buildList {
        if (name.isBlank()) add("Name is empty")
        if (name.length > 100) add("Name is longer than 100 characters")
        if (deviceIds.isEmpty()) add("Pick a shutter")
        if (weekdays.isEmpty()) add("Pick at least one day")
        if (!end.isAfter(start)) add("End time must be after start time")
        else if (minutes() > MAX_MINUTES) add("Ramp can be at most ${MAX_MINUTES / 60} hours")
        if (end.plusMinutes(intervalMinutes.toLong()).isBefore(end)) add("Final step would pass midnight")
        if (endPercent !in 0..100) add("End % must be 0–100")
    }

    private fun minutes(): Int = Duration.between(start, end).toMinutes().toInt()

    /** Ramp steps every interval (last one exactly at [end]), plus the fixed final step. */
    fun steps(): List<Step> {
        val total = minutes()
        if (total <= 0) return listOf(Step(start, endPercent))
        val offsets = (0 until total step intervalMinutes).toList() + total
        val ramp = offsets.map { m -> Step(start.plusMinutes(m.toLong()), percentAt((m + intervalMinutes).toDouble() / (total + intervalMinutes))) }
        return ramp + Step(end.plusMinutes(intervalMinutes.toLong()), finalPercent)
    }

    private fun percentAt(t: Double): Int {
        val f = if (ramp == Ramp.EASE_IN) EASE_LINEAR_SHARE * t + (1 - EASE_LINEAR_SHARE) * t * t else t
        return (endPercent * f).roundToInt()
    }

    fun toSpec(description: String? = null): AutomationSpec {
        val steps = steps()
        val actions = buildList {
            steps.forEachIndexed { i, s ->
                if (i > 0) {
                    val gap = Duration.between(steps[i - 1].at, s.at)
                    add(DelayAction(gap.toString()))
                }
                add(OpenCloseCommand(deviceIds, s.percent))
            }
        }
        val days = if (weekdays.size == 7) null else weekdays.sortedBy { it.ordinal }
        return AutomationSpec(
            metadata = Metadata(name, description),
            starter = TimeScheduleStarter(at = start.toString(), weekdays = days),
            actions = actions,
        )
    }

    companion object {
        /** Ease-in = mix of linear and quadratic (slow start). */
        const val EASE_LINEAR_SHARE = 0.54
        const val MAX_MINUTES = 4 * 60

        /** The steps actually stored in a spec (may differ from what the current formula would compute). */
        fun stepsOf(spec: AutomationSpec): List<Step> {
            var t = spec.starter.localTime
            return buildList {
                spec.actions.forEach { a ->
                    when (a) {
                        is DelayAction -> t = t.plus(a.duration)
                        is OpenCloseCommand -> add(Step(t, a.openPercent))
                    }
                }
            }
        }

        /** Reverse of [toSpec]: null when the spec isn't a single-group ramp + final step. */
        fun fromSpec(spec: AutomationSpec): ShutterSchedule? {
            val cmds = spec.actions.filterIsInstance<OpenCloseCommand>()
            if (cmds.size < 2 || cmds.map { it.devices.toSet() }.distinct().size != 1) return null
            val times = mutableListOf<LocalTime>()
            var t = spec.starter.localTime
            spec.actions.forEach { a ->
                when (a) {
                    is DelayAction -> t = t.plus(a.duration)
                    is OpenCloseCommand -> times += t
                }
            }
            val rampCmds = cmds.dropLast(1)
            val finalGap = Duration.between(times[times.size - 2], times.last()).toMinutes().toInt()
            if (finalGap <= 0) return null
            val base = ShutterSchedule(
                name = spec.metadata.name,
                deviceIds = cmds.first().devices,
                weekdays = spec.starter.weekdays?.takeIf { it.isNotEmpty() }?.toSet() ?: Weekday.entries.toSet(),
                start = spec.starter.localTime,
                end = times[times.size - 2],
                endPercent = rampCmds.last().openPercent,
                intervalMinutes = finalGap,
                finalPercent = cmds.last().openPercent,
            )
            val actual = cmds.map { it.openPercent }
            fun err(r: Ramp) = base.copy(ramp = r).steps().map { it.percent }
                .let { if (it.size != actual.size) Int.MAX_VALUE else it.zip(actual).sumOf { (a, b) -> abs(a - b) } }
            return base.copy(ramp = Ramp.entries.minBy(::err))
        }
    }
}

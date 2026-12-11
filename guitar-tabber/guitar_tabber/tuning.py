"""Guitar tunings and capo: names, parsing, string labels, and tuning detection.

A tuning is six open-string MIDI numbers, low string first (as in
fretboard.OPEN_STRING_MIDI). A capo on fret N plays like a tuning N semitones
higher whose frets count from the capo, which is how tabs write it.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING, Sequence

from .fretboard import MAX_FRET, OPEN_STRING_MIDI

if TYPE_CHECKING:
    from .pitch import DetectedNote

STANDARD = tuple(OPEN_STRING_MIDI)

TUNINGS: dict[str, tuple[int, ...]] = {
    "standard": STANDARD,  # E A D G B e
    "eb": tuple(m - 1 for m in STANDARD),  # half step down (Sweet Child O' Mine)
    "d": tuple(m - 2 for m in STANDARD),  # whole step down / D standard (Come As You Are)
    "drop-d": (38, 45, 50, 55, 59, 64),
    "drop-c#": (37, 44, 49, 54, 58, 63),  # drop D a half step down
    "drop-c": (36, 43, 48, 53, 57, 62),
    "c": tuple(m - 4 for m in STANDARD),
    "open-g": (38, 43, 50, 55, 59, 62),
    "open-d": (38, 45, 50, 54, 57, 62),
    "open-e": (40, 47, 52, 56, 59, 64),
    "dadgad": (38, 45, 50, 55, 57, 62),
}
ALIASES = {
    "e": "standard", "e-standard": "standard",
    "half-step-down": "eb", "eb-standard": "eb", "d#": "eb",
    "whole-step-down": "d", "d-standard": "d",
    "dropd": "drop-d", "drop-db": "drop-c#",
}

# Tunings ``detect_tuning`` chooses from: the ones popular songs use with
# ordinary (standard-style) shapes. Open tunings need a slide/chord context
# that note costs alone can't tell apart, so they must be asked for by name.
DETECT_CANDIDATES = ("standard", "eb", "d", "drop-d")
# Cost per note a non-standard tuning must save over standard before it
# wins, so a song in Eb or Ab played in standard tuning is not re-tuned just
# because it has fewer open strings. Drop D only changes the low string, so
# its savings are small and its threshold is too. The thresholds only gate
# leaving standard: among the other tunings the cheapest wins outright, so a
# low threshold can't make drop D beat a cheaper D standard.
DETECT_PRIOR = {"standard": 0.0, "eb": 0.12, "d": 0.12, "drop-d": 0.03}
UNPLAYABLE_COST = 4.0  # per note that has no position in a tuning...
STRAY_SHARE = 0.02  # ...beyond this share of the notes: transcription strays
# (bass bleed, a sub-octave ghost) must not re-tune a standard song

_NOTE_NAMES = ("C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B")
_PC = {n.lower(): i for i, n in enumerate(_NOTE_NAMES)}
_PC.update({"c#": 1, "d#": 3, "f#": 6, "g#": 8, "a#": 10, "cb": 11, "fb": 4, "e#": 5, "b#": 0})


def note_name(midi: int, octave: bool = False) -> str:
    name = _NOTE_NAMES[midi % 12]
    return f"{name}{midi // 12 - 1}" if octave else name


def _parse_note(tok: str) -> int:
    m = re.fullmatch(r"([A-Ga-g][#b]?)(-?\d)", tok)
    if not m:
        raise ValueError(f"bad note {tok!r}: use names with octaves like D2, or MIDI numbers")
    return _PC[m.group(1).lower()] + 12 * (int(m.group(2)) + 1)


def parse_tuning(spec: str | Sequence[int]) -> tuple[int, ...]:
    """
    A tuning from a name ("standard", "eb", "d", "drop-d", ...), six note names
    low to high ("D2 A2 D3 G3 B3 E4") or six MIDI numbers ("38,45,50,55,59,64").
    """
    if not isinstance(spec, str):
        tuning = tuple(int(m) for m in spec)
    else:
        key = spec.strip().lower().replace("_", "-").replace(" ", "-")
        key = ALIASES.get(key, key)
        if key in TUNINGS:
            return TUNINGS[key]
        toks = [t for t in re.split(r"[\s,]+", spec.strip()) if t]
        tuning = tuple(int(t) if t.lstrip("-").isdigit() else _parse_note(t) for t in toks)
    if len(tuning) != 6:
        names = ", ".join(TUNINGS)
        raise ValueError(f"unknown tuning {spec!r}: give one of {names}, or six notes low to high")
    if any(not 20 <= m <= 90 for m in tuning):
        raise ValueError(f"tuning {spec!r} has a string outside the guitar range")
    return tuning


def tuning_name(tuning: Sequence[int]) -> str | None:
    t = tuple(tuning)
    return next((name for name, v in TUNINGS.items() if v == t), None)


def describe(tuning: Sequence[int], capo: int = 0) -> str:
    """e.g. 'Eb Ab Db Gb Bb Eb (eb)' or 'D A D G B E (drop-d), capo 2'."""
    notes = " ".join(note_name(m) for m in tuning)
    name = tuning_name(tuning)
    text = f"{notes} ({name})" if name else notes
    return f"{text}, capo {capo}" if capo else text


def with_capo(tuning: Sequence[int], capo: int) -> tuple[int, ...]:
    """The open strings a capo on fret ``capo`` sounds (frets then count from the capo)."""
    if not 0 <= capo < MAX_FRET:
        raise ValueError(f"capo must be between 0 and {MAX_FRET - 1}, got {capo}")
    return tuple(m + capo for m in tuning)


def string_labels(tuning: Sequence[int]) -> dict[int, str]:
    """Tab labels per string index, high string lower-cased when it shares the low string's name."""
    labels = {i: note_name(m) for i, m in enumerate(tuning)}
    top = len(tuning) - 1
    if labels[top] == labels[0]:
        labels[top] = labels[top].lower()
    return labels


def detect_tuning(
    notes: list[DetectedNote],
    candidates: Sequence[str] = DETECT_CANDIDATES,
    capo: int = 0,
) -> tuple[tuple[int, ...], dict[str, float]]:
    """
    Pick the tuning under which the notes are easiest to play.

    Each candidate fingers the whole sequence (the same Viterbi as the tab);
    cheapest non-standard one replaces standard if it saves more than its
    DETECT_PRIOR per note. Notes a tuning can't reach (a low D in standard)
    cost UNPLAYABLE_COST each, past a STRAY_SHARE allowance. Returns the
    tuning and each candidate's per-note cost (without prior), for logging.
    """
    from .tab import fingering_cost

    if not notes:
        return STANDARD, {}
    costs: dict[str, float] = {}
    stray = STRAY_SHARE * len(notes)
    for name in candidates:
        tuning = parse_tuning(name)
        cost, unplayable = fingering_cost(notes, tuning=with_capo(tuning, capo), max_fret=MAX_FRET - capo)
        costs[name] = (cost + UNPLAYABLE_COST * max(0.0, unplayable - stray)) / len(notes)
    others = [c for c in costs if parse_tuning(c) != STANDARD]
    best = min(others, key=costs.__getitem__) if others else None
    if best is None or (
        any(parse_tuning(c) == STANDARD for c in costs)
        and costs[best] + DETECT_PRIOR.get(best, 0.12) >= min(costs[c] for c in costs if c not in others)
    ):
        return STANDARD, costs
    return parse_tuning(best), costs

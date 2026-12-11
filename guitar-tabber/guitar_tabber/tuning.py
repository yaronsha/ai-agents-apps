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
UNPLAYABLE_COST = 4.0  # per note with no position, when comparing tunings
# Fingering cost alone can't pick a tuning on real transcriptions: on the
# benchmark it moved standard GuitarSet takes to drop D or Eb for savings of a
# few hundredths per note. What does tell is the bass: the open low string is
# the commonest low note of a song (E2 in standard, Eb2 in Eb, D2 in D and
# drop D). A D-standard riff still plays E2 (fret 2) about as often as its
# open D2, while transcription strays put far fewer notes below E2 in a
# standard song (Nothing Else Matters, basic-pitch: 0.46 D2 per E2; Come As
# You Are: 0.81-0.86). So the most-played of D2 and Eb2 is taken, if it has
# enough notes and at least BASS_RATIO of the E2 count; else standard. Fingering cost only chooses among tunings sharing that low string
# (D standard or drop D).
MIN_BASS_NOTES = 4  # fewer than this: no evidence
BASS_RATIO = 0.6  # low-string notes per E2 note needed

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
    """
    Tab labels per string index, all different: the top string is lower-case
    (as in "e"), so is the highest copy of any other repeated name (DADGAD:
    D A D G a d), and names still repeated get their octave (D2 ... D3).
    """
    labels = {i: note_name(m) for i, m in enumerate(tuning)}
    top = len(tuning) - 1
    labels[top] = labels[top].lower()
    for name in sorted(set(labels.values())):
        same = [i for i, v in labels.items() if v == name]
        if len(same) > 1 and name.lower() not in labels.values():
            labels[max(same)] = name.lower()
    for name in sorted(set(labels.values())):
        same = [i for i, v in labels.items() if v == name]
        if len(same) > 1:
            for i in same:
                labels[i] = note_name(tuning[i], octave=True)
    return labels


def detect_tuning(
    notes: list[DetectedNote],
    candidates: Sequence[str] = DETECT_CANDIDATES,
    capo: int = 0,
) -> tuple[tuple[int, ...], dict[str, float]]:
    """
    Pick the tuning from the notes.

    The most-played candidate low string below E2 (D2 or Eb2, plus any capo)
    is taken as the open low string if it is played at least MIN_BASS_NOTES
    times and at least BASS_RATIO times as often as E2; otherwise the answer
    is standard. Candidates sharing that
    low string are told apart by fingering cost (the tab's Viterbi). Returns
    the tuning and the per-note fingering cost of each candidate considered
    (empty when only one was possible), for logging.
    """
    from collections import Counter

    from .tab import fingering_cost

    e2 = min(STANDARD)
    lows = sorted({min(parse_tuning(c)) for c in candidates if min(parse_tuning(c)) < e2})
    bass = Counter(n.midi - capo for n in notes if lows and lows[0] <= n.midi - capo <= e2)
    # The most-played candidate low string (ties: the higher), if it has enough
    # notes of its own: comparing each only with E2 would let a few D2 strays
    # beat the open Eb2 of an Eb song, where E2 (fret 1) is rare.
    low = max(lows, key=lambda m: (bass[m], m)) if lows else None
    if low is None or bass[low] < MIN_BASS_NOTES or bass[low] < BASS_RATIO * bass[e2]:
        return STANDARD, {}
    eligible = [c for c in candidates if min(parse_tuning(c)) == low]
    if len(eligible) == 1:
        return parse_tuning(eligible[0]), {}
    costs: dict[str, float] = {}
    for name in eligible:
        cost, unplayable = fingering_cost(notes, tuning=with_capo(parse_tuning(name), capo),
                                          max_fret=MAX_FRET - capo)
        costs[name] = (cost + UNPLAYABLE_COST * unplayable) / len(notes)
    return parse_tuning(min(costs, key=costs.__getitem__)), costs

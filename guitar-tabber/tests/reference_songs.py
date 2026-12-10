"""Reference melodies with known tablature, for accuracy testing.

All tunes are public domain (traditional / pre-1900 compositions) or simple
exercises. Each note is (string_index, fret, beats), string_index 0 = low E.
"""

from __future__ import annotations

import sys
from dataclasses import dataclass
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from guitar_tabber.fretboard import OPEN_STRING_MIDI  # noqa: E402

# string indices
E, A, D, G, B, e = range(6)


@dataclass(frozen=True)
class RefNote:
    time: float
    duration: float
    string_index: int
    fret: int

    @property
    def midi(self) -> int:
        return OPEN_STRING_MIDI[self.string_index] + self.fret


@dataclass(frozen=True)
class RefSong:
    name: str
    bpm: float
    notes: tuple[RefNote, ...]
    polyphonic: bool = False


def _seq(name: str, bpm: float, events, lead_in: float = 0.25) -> RefSong:
    beat = 60.0 / bpm
    t = lead_in
    notes = []
    for s, f, beats in events:
        notes.append(RefNote(t, beats * beat, s, f))
        t += beats * beat
    return RefSong(name, bpm, tuple(notes))


# Beethoven, "Ode to Joy" (1824), first-position melody.
# Exercises repeated notes (E E, G G, C C) and semitone steps (E-F).
ODE_TO_JOY = _seq(
    "ode_to_joy",
    110,
    [
        (e, 0, 1), (e, 0, 1), (e, 1, 1), (e, 3, 1),
        (e, 3, 1), (e, 1, 1), (e, 0, 1), (B, 3, 1),
        (B, 1, 1), (B, 1, 1), (B, 3, 1), (e, 0, 1),
        (e, 0, 1.5), (B, 3, 0.5), (B, 3, 2),
    ],
)

# Traditional, "Greensleeves" (16th c.), opening phrase in A minor.
# Exercises semitone steps (E-F, G#-A) and a repeated A.
GREENSLEEVES = _seq(
    "greensleeves",
    150,
    [
        (G, 2, 1),
        (B, 1, 2), (B, 3, 1), (e, 0, 1.5), (e, 1, 0.5), (e, 0, 1),
        (B, 3, 2), (B, 0, 1), (G, 0, 1.5), (G, 2, 0.5), (B, 0, 1),
        (B, 1, 2), (G, 2, 1), (G, 2, 1.5), (G, 1, 0.5), (G, 2, 1),
        (B, 0, 2), (G, 1, 1), (D, 2, 2),
    ],
)

# A minor pentatonic, 5th position, up and down in eighth notes.
# Pitches are unambiguous but the expected fingering is NOT the lowest fret.
_PENTA_UP = [
    (E, 5), (E, 8), (A, 5), (A, 7), (D, 5), (D, 7),
    (G, 5), (G, 7), (B, 5), (B, 8), (e, 5), (e, 8),
]
PENTATONIC_5TH = _seq(
    "pentatonic_5th_pos",
    100,
    [(s, f, 0.5) for s, f in _PENTA_UP + _PENTA_UP[-2::-1]],
)

# Repeated re-plucked notes on one pitch (eighths), then a chromatic walk.
REPEATS_AND_CHROMATIC = _seq(
    "repeats_and_chromatic",
    120,
    [(A, 0, 0.5)] * 8
    + [(A, f, 0.5) for f in range(0, 6)]
    + [(D, 0, 0.5)] * 4
    + [(D, f, 0.5) for f in (1, 2, 3, 4)],
)

# Fast run: A minor scale in 16th notes at 180 bpm (about 83 ms per note).
FAST_RUN = _seq(
    "fast_run_16ths",
    180,
    [(s, f, 0.25) for s, f in [
        (G, 2), (B, 0), (B, 1), (B, 3), (e, 0), (e, 1), (e, 3), (e, 5),
        (e, 3), (e, 1), (e, 0), (B, 3), (B, 1), (B, 0), (G, 2), (G, 2),
    ]],
)


def _romanza() -> RefSong:
    """Anonymous, "Spanish Romance" opening (19th c.): triplet arpeggios, bass on beat."""
    bpm = 75
    trip = 60.0 / bpm / 3
    t = 0.25
    melody = [7, 7, 7, 7, 5, 3, 3, 2, 0]
    notes = []
    for bar in range(3):
        bass = RefNote(t, trip * 9, E, 0)
        notes.append(bass)
        for k in range(3):
            top = melody[bar * 3 + k]
            notes.append(RefNote(t, trip, e, top))
            notes.append(RefNote(t + trip, trip, B, 0))
            notes.append(RefNote(t + 2 * trip, trip, G, 0))
            t += 3 * trip
    notes.sort(key=lambda n: (n.time, n.string_index))
    return RefSong("romanza_poly", bpm, tuple(notes), polyphonic=True)


ROMANZA = _romanza()


def _strummed_chords() -> RefSong:
    """Open chords and a power chord, each down-strummed twice (re-strum on beat 2)."""
    bpm = 90
    beat = 60.0 / bpm
    strum_gap = 0.012  # seconds between strings in a down-strum
    chords = [
        {E: 0, A: 2, D: 2, G: 1, B: 0, e: 0},  # E major
        {A: 0, D: 2, G: 2, B: 1, e: 0},  # A minor
        {E: 3, A: 2, D: 0, G: 0, B: 0, e: 3},  # G major
        {A: 3, D: 2, G: 0, B: 1, e: 0},  # C major
        {D: 0, G: 2, B: 3, e: 2},  # D major
        {A: 0, D: 2, G: 2},  # A5 power chord
    ]
    t = 0.25
    notes = []
    for chord in chords:
        for _ in range(2):
            for k, (s, f) in enumerate(sorted(chord.items())):
                notes.append(RefNote(t + k * strum_gap, beat, s, f))
            t += beat
    notes.sort(key=lambda n: (n.time, n.string_index))
    return RefSong("strummed_chords", bpm, tuple(notes), polyphonic=True)


STRUMMED = _strummed_chords()

def _travis() -> RefSong:
    """Travis picking on C and G: alternating thumb bass with pinches and off-beat fingers."""
    bpm = 100
    eighth = 60.0 / bpm / 2
    # (bass1, bass2, fingers) per bar; fingers play on the off-beats, a pinch on beat 1
    bars = [
        ((A, 3), (D, 2), [(B, 1), (G, 0), (e, 0), (G, 0)]),  # C
        ((A, 3), (D, 2), [(B, 1), (G, 0), (e, 0), (G, 0)]),
        ((E, 3), (D, 0), [(B, 0), (G, 0), (e, 3), (G, 0)]),  # G
        ((E, 3), (D, 0), [(B, 0), (G, 0), (e, 3), (G, 0)]),
    ]
    t = 0.25
    notes = []
    for b1, b2, fingers in bars:
        basses = [b1, b2, b1, b2]
        for beat in range(4):
            s, f = basses[beat]
            notes.append(RefNote(t, 2 * eighth, s, f))
            if beat == 0:  # pinch: top note together with the bass
                notes.append(RefNote(t, eighth, fingers[2][0], fingers[2][1]))
            fs, ff = fingers[beat]
            notes.append(RefNote(t + eighth, eighth, fs, ff))
            t += 2 * eighth
    notes.sort(key=lambda n: (n.time, n.string_index))
    return RefSong("travis_picking", bpm, tuple(notes), polyphonic=True)


TRAVIS = _travis()

SONGS = (ODE_TO_JOY, GREENSLEEVES, PENTATONIC_5TH, REPEATS_AND_CHROMATIC, FAST_RUN, ROMANZA, TRAVIS, STRUMMED)

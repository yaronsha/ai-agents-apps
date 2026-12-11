"""Tunings and capo in the fret mapper, the tab output and the benchmark (no audio needed)."""

import sys
from pathlib import Path
from typing import NamedTuple

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "tests"))

from guitar_tabber.tab import format_ascii_tab, tab_fingerings  # noqa: E402
from guitar_tabber.tuning import (  # noqa: E402
    STANDARD, TUNINGS, describe, detect_tuning, parse_tuning, string_labels,
)
from reference_songs import SONGS  # noqa: E402


class Note(NamedTuple):
    """Stand-in for pitch.DetectedNote, which needs librosa to import."""

    time: float
    duration: float
    hz: float
    midi: int
    confidence: float


def notes_of(song, tuning):
    """A reference tune's tab played on a guitar in ``tuning`` (same strings and frets)."""
    out = [Note(n.time, n.duration, 0.0, tuning[n.string_index] + n.fret, 1.0) for n in song.notes]
    return sorted(out, key=lambda n: n.time)


def repeated(notes, times=4):
    """A tune played ``times`` times in a row: a song's worth of bass notes for detect_tuning."""
    span = max(n.time + n.duration for n in notes) + 1.0
    return [n._replace(time=n.time + k * span) for k in range(times) for n in notes]


def song(name):
    return next(s for s in SONGS if s.name == name)


# ---------------------------------------------------------------- parsing

@pytest.mark.parametrize("spec, expected", [
    ("standard", (40, 45, 50, 55, 59, 64)),
    ("Eb", (39, 44, 49, 54, 58, 63)),
    ("half step down", (39, 44, 49, 54, 58, 63)),
    ("d", (38, 43, 48, 53, 57, 62)),
    ("drop-d", (38, 45, 50, 55, 59, 64)),
    ("D2 A2 D3 G3 B3 E4", (38, 45, 50, 55, 59, 64)),
    ("Eb2 Ab2 Db3 Gb3 Bb3 Eb4", (39, 44, 49, 54, 58, 63)),
    ("C#2,G#2,C#3,F#3,A#3,D#4", (37, 44, 49, 54, 58, 63)),
    ("38,45,50,55,59,64", (38, 45, 50, 55, 59, 64)),
])
def test_parse_tuning(spec, expected):
    assert parse_tuning(spec) == expected


@pytest.mark.parametrize("spec", ["banana", "E2 A2 D3", "H2 A2 D3 G3 B3 E4", "1,2,3,4,5,6"])
def test_parse_tuning_rejects_nonsense(spec):
    with pytest.raises(ValueError):
        parse_tuning(spec)


def test_labels_and_description():
    assert string_labels(STANDARD) == {0: "E", 1: "A", 2: "D", 3: "G", 4: "B", 5: "e"}
    assert string_labels(TUNINGS["d"]) == {0: "D", 1: "G", 2: "C", 3: "F", 4: "A", 5: "d"}
    assert string_labels(TUNINGS["drop-d"])[0] == "D"
    assert describe(TUNINGS["eb"], 2) == "Eb Ab Db Gb Bb Eb (eb), capo 2"


def test_ascii_tab_uses_tuning_labels_and_aligns_them():
    tab = format_ascii_tab([{0: 0}], labels=string_labels(TUNINGS["eb"]))
    lines = tab.splitlines()
    assert lines[0].startswith("eb|") and lines[-1].startswith("Eb|")
    assert len({line.index("|") for line in lines}) == 1


# ---------------------------------------------------------------- fret mapping

def test_low_d_only_exists_in_d_tunings():
    low_d = [Note(0.0, 0.5, 0.0, 38, 1.0)]
    assert tab_fingerings(low_d)[1] == [None]  # standard tuning: no string goes that low
    for name in ("d", "drop-d"):
        pos = tab_fingerings(low_d, tuning=TUNINGS[name])[1][0]
        assert (pos.string_index, pos.fret) == (0, 0)


@pytest.mark.parametrize("name", ["eb", "d", "drop-d"])
def test_tune_in_other_tuning_gets_its_own_tab_back(name):
    """The same shapes played in Eb or D come back with the same strings and frets."""
    for tune in ("romanza_poly", "strummed_chords"):
        s = song(tune)
        std = [(p.string_index, p.fret) for p in tab_fingerings(notes_of(s, STANDARD))[1]]
        got = [(p.string_index, p.fret) for p in tab_fingerings(notes_of(s, TUNINGS[name]), tuning=TUNINGS[name])[1]]
        if name == "drop-d":  # only the low string differs; most of the tab is unchanged
            assert sum(a == b for a, b in zip(std, got)) >= 0.8 * len(std)
        else:
            assert got == std, tune


def test_capo_frets_count_from_the_capo():
    # Capo 2 in standard: the open low string sounds F#2 (42) and is written 0
    notes = [Note(0.0, 0.5, 0.0, 42, 1.0), Note(0.5, 0.5, 0.0, 47, 1.0)]
    pos = tab_fingerings(notes, capo=2)[1]
    assert [(p.string_index, p.fret) for p in pos] == [(0, 0), (1, 0)]
    # Nothing behind the capo: a pitch below the capoed low string has no place
    assert tab_fingerings([Note(0.0, 0.5, 0.0, 41, 1.0)], capo=2)[1] == [None]


# ---------------------------------------------------------------- detection

@pytest.mark.parametrize("tune", [s.name for s in SONGS])
def test_detect_never_retunes_a_standard_tune(tune):
    tuning, _ = detect_tuning(notes_of(song(tune), STANDARD))
    assert tuning == STANDARD


@pytest.mark.parametrize("name", ["standard", "eb", "d", "drop-d"])
@pytest.mark.parametrize("tune", ["romanza_poly", "strummed_chords"])
def test_detect_tuning_from_low_open_strings(tune, name):
    tuning, costs = detect_tuning(repeated(notes_of(song(tune), TUNINGS[name])))
    assert tuning == TUNINGS[name], costs


def test_detect_needs_bass_evidence():
    """Without low notes (or with only a couple), stay in standard: fingering ease alone isn't evidence."""
    assert detect_tuning(notes_of(song("greensleeves"), TUNINGS["eb"]))[0] == STANDARD
    assert detect_tuning(notes_of(song("romanza_poly"), TUNINGS["eb"]))[0] == STANDARD  # 3 low notes


# ---------------------------------------------------------------- benchmark

def test_benchmark_track_tuning_from_tags_and_reference():
    from benchmark.datasets import Track, infer_tuning
    from benchmark.metrics import TabNote

    ref_d = [TabNote(0, 1, 38, 0, 0), TabNote(1, 2, 45, 1, 2), TabNote(2, 3, 62, 5, 0)]
    assert infer_tuning(ref_d) == TUNINGS["d"]  # unseen strings move with the rest
    assert infer_tuning([TabNote(0, 1, 38, 0, 0), TabNote(1, 2, 45, 1, 0)]) == TUNINGS["drop-d"]
    assert infer_tuning([TabNote(0, 1, 60)]) == STANDARD
    t = Track("x", "songs", Path("x.wav"), ref_d, {"tuning:eb", "capo", "capo:3"})
    assert (t.tuning, t.capo) == (TUNINGS["eb"], 3)
    assert Track("y", "songs", Path("y.wav"), ref_d).tuning == TUNINGS["d"]


@pytest.mark.parametrize("name", ["eb", "d"])
def test_oracle_fretting_scores_tunes_in_other_tunings(name):
    """Issue 93: perfect notes in D or Eb scored tab_f1 0, as the fretter assumed standard."""
    from benchmark.datasets import Track
    from benchmark.engines import Fretter, resolve_tuning
    from benchmark.metrics import TabNote, score_track, track_metrics

    tuning = TUNINGS[name]
    s = song("romanza_poly")
    ref = [TabNote(n.time, n.time + n.duration, float(tuning[n.string_index] + n.fret), n.string_index, n.fret)
           for n in s.notes]
    track = Track(s.name, "songs", Path("x.wav"), ref, {f"tuning:{name}"})
    fretter = Fretter("app")
    bare = [TabNote(n.onset, n.offset, n.midi) for n in ref]
    m_std = track_metrics(score_track(ref, fretter(bare), STANDARD))
    est = fretter(bare, *resolve_tuning("ref", track))
    m = track_metrics(score_track(ref, est, fretter.tuning_used))
    assert m_std["tab_f1"] < 0.2
    assert m["tab_f1"] > 0.8 and m["playable"] == pytest.approx(1.0)
    long = [TabNote(n.onset + k * 100, n.offset + k * 100, n.midi, n.string, n.fret) for k in range(4) for n in ref]
    est_auto = fretter([TabNote(n.onset, n.offset, n.midi) for n in long], *resolve_tuning("auto", track))
    assert fretter.tuning_used == tuning
    assert track_metrics(score_track(long, est_auto, fretter.tuning_used))["tab_f1"] == pytest.approx(m["tab_f1"])


def test_capo_frets_from_the_nut_in_the_benchmark():
    """References count frets from the nut (capo included); the fretter's output must too."""
    from benchmark.datasets import Track
    from benchmark.engines import Fretter, resolve_tuning
    from benchmark.metrics import TabNote

    ref = [TabNote(0, 0.5, 42.0, 0, 2), TabNote(0.5, 1, 47.0, 1, 2)]
    track = Track("c", "songs", Path("c.wav"), ref, {"tuning:standard", "capo", "capo:2"})
    est = Fretter("app")([TabNote(n.onset, n.offset, n.midi) for n in ref], *resolve_tuning("ref", track))
    assert [(n.string, n.fret) for n in est] == [(0, 2), (1, 2)]


def test_playability_checks_frets_against_the_tuning():
    from benchmark.metrics import TabNote, playability

    est = [TabNote(0, 1, 38.0, 0, 0)]
    assert playability(est) == (0, 1)
    assert playability(est, TUNINGS["drop-d"]) == (1, 1)


def test_detect_ignores_a_few_stray_low_notes():
    """A couple of sub-E ghosts (bass bleed) must not re-tune a standard song."""
    notes = repeated(notes_of(song("romanza_poly"), STANDARD))
    strays = [Note(notes[i].time + 0.01, 0.2, 0.0, m, 0.5) for i, m in ((5, 38), (40, 38), (70, 39))]
    tuning, costs = detect_tuning(sorted(notes + strays, key=lambda n: n.time))
    assert tuning == STANDARD, costs


def test_detect_prefers_cheaper_d_standard_over_drop_d():
    """Both have a low D string; the fingering cost decides between them."""
    tuning, costs = detect_tuning(repeated(notes_of(song("romanza_poly"), TUNINGS["d"])))
    assert costs["d"] < costs["drop-d"] and tuning == TUNINGS["d"]


@pytest.mark.parametrize("counts, expected", [
    ({38: 120, 39: 60, 40: 139}, "d"),  # Come As You Are: E2 at fret 2 outnumbers open D2
    ({38: 195, 39: 58, 40: 242}, "d"),
    ({39: 44}, "eb"),  # Sweet Child
    ({38: 1, 39: 32, 40: 6}, "eb"),
    ({38: 172, 40: 370}, "standard"),  # Nothing Else Matters with basic-pitch strays
    ({38: 11, 40: 272}, "standard"),  # Tears in Heaven
    ({38: 3, 40: 0}, "standard"),  # too few to count
])
def test_detect_low_string_from_bass_counts(counts, expected):
    """Bass-note counts measured on the benchmark songs (oracle and basic-pitch notes)."""
    upper = [Note(0.5 * k, 0.4, 0.0, 57 + k % 5, 1.0) for k in range(40)]
    bass = [Note(0.5 * k + 0.25, 0.2, 0.0, m, 1.0) for m, c in counts.items() for k in range(c)]
    tuning, costs = detect_tuning(sorted(upper + bass, key=lambda n: n.time))
    assert tuning in ((TUNINGS["d"], TUNINGS["drop-d"]) if expected == "d" else (TUNINGS[expected],)), costs


def test_detect_eb_song_with_a_few_d2_strays_stays_eb():
    """Review of PR 95: D2 strays must not beat the open Eb2 of an Eb song (E2 is rare there)."""
    midis = [39] * 20 + [40] * 2 + [38] * 4 + [46, 51, 55, 58] * 10
    notes = [Note(0.3 * k, 0.25, 0.0, m, 1.0) for k, m in enumerate(midis)]
    tuning, costs = detect_tuning(notes)
    assert tuning == TUNINGS["eb"], costs


@pytest.mark.parametrize("name, expected", [
    ("standard", "E A D G B e"),
    ("drop-d", "D A d G B e"),
    ("dadgad", "D2 A D3 G a d"),
    ("open-g", "D2 G D3 g B d"),
    ("open-d", "D2 A D3 Gb a d"),
    ("drop-c#", "Db Ab db Gb Bb eb"),
    ("eb", "Eb Ab Db Gb Bb eb"),
])
def test_string_labels_are_unique(name, expected):
    labels = string_labels(TUNINGS[name])
    assert " ".join(labels[i] for i in range(6)) == expected
    assert len(set(labels.values())) == 6


def test_merging_tracks_with_different_tunings_is_refused(tmp_path, monkeypatch):
    from benchmark import align
    from benchmark.metrics import TabNote

    tags = {0: {"tuning:drop-d"}, 1: {"tuning:standard"}, 2: {"tuning:drop-d"}}
    monkeypatch.setattr(align, "read_gpif", lambda path, t, m: ([TabNote(t, t + 1, 50.0, 2, 0)], tags[t]))
    path = tmp_path / "x.gp"
    with pytest.raises(ValueError, match="differ in tuning"):
        align.read_tab(path, [0, 1])
    notes, merged = align.read_tab(path, [0, 2])
    assert "tuning:drop-d" in merged


def test_custom_dataset_tuning_sidecar(tmp_path):
    import numpy as np
    import soundfile as sf

    from benchmark.datasets import load

    sf.write(tmp_path / "riff.wav", np.zeros(4410), 44100)
    (tmp_path / "riff.csv").write_text("onset,offset,string,fret\n0.0,0.5,0,0\n0.5,1.0,1,2\n")
    (tmp_path / "riff.tuning").write_text("d\ncapo 1\n")
    (t,) = load(f"custom:{tmp_path}")
    assert [n.midi for n in t.ref] == [38, 45]
    assert (t.tuning, t.capo) == (TUNINGS["d"], 1)


def test_pyin_floor_follows_a_tuning_below_d2(tmp_path, monkeypatch):
    """Review of PR 95: pyin's 65 Hz floor and its D2 salience floor must move down for drop C / C."""
    np = pytest.importorskip("numpy")
    sf = pytest.importorskip("soundfile")
    pytest.importorskip("librosa")
    from guitar_tabber import pipeline

    seen = []
    monkeypatch.setattr(pipeline, "detect_notes", lambda y, sr, **kw: seen.append(kw) or [])
    sf.write(tmp_path / "x.wav", np.zeros(2205), 22050)
    pipeline.detect_notes_for_engine(tmp_path / "x.wav", "pyin", lowest_midi=40)
    pipeline.detect_notes_for_engine(tmp_path / "x.wav", "pyin", lowest_midi=36)  # C2
    assert seen[0] == {}
    assert seen[1]["midi_floor"] == 36 and seen[1]["fmin_hz"] < 65.4 * 0.98

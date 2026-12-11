"""Learned fret decoder (issue #92): no audio, no datasets needed."""

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from guitar_tabber.fret_decoder import FretModel, decode_fingerings, load_model  # noqa: E402
from guitar_tabber.fretboard import OPEN_STRING_MIDI, map_sequence_to_frets  # noqa: E402

STRINGS = "EADGBe"


def midi(pos: str) -> int:
    return OPEN_STRING_MIDI[STRINGS.index(pos[0])] + int(pos[1:])


def names(fingerings):
    return ["+".join(f"{STRINGS[p.string_index]}{p.fret}" for p in f) for f in fingerings]


CASES = [
    ["E5", "E8", "A5", "A7", "D5", "D7", "G5", "G7", "B5", "B8", "e5", "e8"],
    ["e0", "e0", "e1", "e3", "e3", "e1", "e0", "B3", "B1", "B1", "B3"],
    ["e7", "B0", "G0"] * 3 + ["e5", "B0", "G0", "e3", "B0", "G0"],
    ["D12", "D14", "G12", "B13", "B15"],
]


@pytest.mark.parametrize("line", CASES)
def test_default_weights_match_the_handtuned_mapper(line):
    frames = [[midi(p)] for p in line]
    assert names(decode_fingerings(frames, model=FretModel())) == names(map_sequence_to_frets(frames))


def test_default_cost_matches_handtuned_for_a_wide_frame_with_open_strings():
    from guitar_tabber.fret_decoder import decode_with_cost
    from guitar_tabber.fretboard import map_sequence_with_cost

    frames = [[40, 52, 57, 62, 71, 76, 80], [45, 60, 64]]  # greedy fallback: open E + frets 12-17
    want_f, want_c = map_sequence_with_cost(frames)
    got_f, got_c = decode_with_cost(frames, model=FretModel())
    assert names(got_f) == names(want_f)
    assert got_c == pytest.approx(want_c)


def test_model_round_trips_through_json(tmp_path):
    m = FretModel(string_counts={64: [0, 0, 1, 2, 3, 4]})
    assert m.neglogp(5, 0) < m.neglogp(3, 9)
    m.weights["prior"] = 0.7
    m.save(tmp_path / "m.json")
    back = load_model(tmp_path / "m.json")
    assert back.weights["prior"] == pytest.approx(0.7)
    assert back.string_counts == {64: [0.0, 0.0, 1.0, 2.0, 3.0, 4.0]}


def test_missing_model_file_falls_back_to_handtuned(tmp_path):
    assert load_model(tmp_path / "nope.json").weights == FretModel().weights


def _tab_notes(line, step=0.25):
    from benchmark.metrics import TabNote

    out = []
    for i, p in enumerate(line):
        s, f = STRINGS.index(p[0]), int(p[1:])
        out.append(TabNote(i * step, i * step + step * 0.9, float(OPEN_STRING_MIDI[s] + f), s, f))
    return out


def test_perceptron_learns_a_players_habit():
    pytest.importorskip("scipy")
    from benchmark.train_fretter import evaluate, piece_from_notes, train

    # This "player" plays a melody high on the neck (7th position) that the
    # hand-tuned costs put in open position.
    habit = ["D9", "G7", "G9", "B8", "B10", "e7", "B10", "B8", "G9", "G7", "D9", "D7"]
    pieces = [piece_from_notes(f"t{i}", "p", {"single"}, _tab_notes(habit)) for i in range(6)]
    before = evaluate(pieces, FretModel())["all"]
    model = train(pieces, epochs=4, log=lambda s: None)
    after = evaluate(pieces, model)["all"]
    assert before <= 0.5
    assert after == 1.0


def test_train_fretter_cli_on_fake_guitarset(tmp_path, monkeypatch):
    pytest.importorskip("scipy")
    from benchmark.cli import main

    root = tmp_path / "guitarset" / "annotation"
    root.mkdir(parents=True)
    lines = {
        "00_BN1-129-Eb_solo": ["e5", "e8", "B5", "B8", "G5", "G7", "D5", "D7"],
        "01_Rock1-90-C#_comp": ["A3", "D2", "G0", "B1", "e0", "B1", "G0", "D2"],
    }
    for tid, line in lines.items():
        anns = []
        for s in range(6):
            data = [{"time": i * 0.3, "duration": 0.25, "value": float(OPEN_STRING_MIDI[s] + int(p[1:])),
                     "confidence": None} for i, p in enumerate(line) if STRINGS.index(p[0]) == s]
            anns.append({"namespace": "note_midi", "annotation_metadata": {"data_source": str(s)}, "data": data})
        (root / f"{tid}.jams").write_text(json.dumps({"annotations": anns}))
    monkeypatch.setenv("GUITAR_TABBER_DATA", str(tmp_path))
    out = tmp_path / "model.json"
    assert main(["train-fretter", "--epochs", "2", "--out", str(out), "--report", str(tmp_path / "r.json")]) == 0
    model = load_model(out)
    assert model.string_counts and model.meta["epochs"] == 2
    assert set(json.loads((tmp_path / "r.json").read_text())["cv"]) == {"00", "01"}


def test_fixed_weights_are_not_trained_and_zero_epochs_keeps_them():
    pytest.importorskip("scipy")
    from benchmark.train_fretter import piece_from_notes, train

    habit = ["D9", "G7", "G9", "B8", "B10", "e7", "B10", "B8", "G9", "G7", "D9", "D7"]
    pieces = [piece_from_notes("t", "p", set(), _tab_notes(habit))]
    m0 = train(pieces, epochs=0, fixed={"prior": 0.5})
    assert m0.weights == {**FretModel().weights, "prior": 0.5}
    m = train(pieces, epochs=3, fixed={"prior": 0.0, "shift": 2.0}, log=lambda s: None)
    assert m.weights["prior"] == 0.0 and m.weights["shift"] == pytest.approx(2.0)


def test_report_skips_files_that_are_not_run_results():
    pytest.importorskip("scipy")
    from benchmark.report import render_report

    assert render_report([{"cv": {}}]) == ""


def test_train_fretter_on_a_tab_folder_only(tmp_path, monkeypatch):
    pytest.importorskip("scipy")
    from benchmark.cli import main

    monkeypatch.setenv("GUITAR_TABBER_DATA", str(tmp_path / "data"))
    songs = tmp_path / "data" / "songs" / "tabs"
    songs.mkdir(parents=True)
    (songs / "kansas-dust-in-the-wind.gp5").write_bytes(b"")
    tabs = tmp_path / "tabs"
    tabs.mkdir()
    line = ["e0", "B1", "G0", "B1", "e3", "B1", "G0", "B1"]
    rows = ["onset,offset,string,fret"] + [
        f"{i * 0.3},{i * 0.3 + 0.25},{STRINGS.index(p[0])},{p[1:]}" for i, p in enumerate(line)]
    for name in ("a", "b", "Kansas - Dust In The Wind (ver 2)"):
        (tabs / f"{name}.csv").write_text("\n".join(rows) + "\n")
    out = tmp_path / "m.json"
    assert main(["train-fretter", "--no-guitarset", "--tabs", str(tabs), "--epochs", "1", "--out", str(out),
                 "--report", str(tmp_path / "r.json")]) == 0
    cv = json.loads((tmp_path / "r.json").read_text())["cv"]
    assert len(cv) == 2  # the Kansas download is a benchmark song: skipped
    assert sum(load_model(out).string_counts[64]) == 2 * line.count("e0")


def test_frets_past_the_neck_do_not_break_training():
    pytest.importorskip("scipy")
    from benchmark.metrics import TabNote
    from benchmark.train_fretter import piece_from_notes, train

    notes = _tab_notes(["e5", "e8", "B5"]) + [TabNote(1.0, 1.2, 64.0 + 30, 5, 30)]
    p = piece_from_notes("t", "p", set(), notes)
    assert len(p.frames) == 3  # the fret-30 note is dropped
    assert FretModel(string_counts={94: [0, 0, 0, 0, 0, 5]}).neglogp(5, 30) == 0.0
    train([p], epochs=1, log=lambda s: None)


def test_benchmark_song_names_match_downloads():
    from benchmark.train_fretter import _squash, is_benchmark_song

    keys = {_squash("sweetchildomine"), _squash("blackbird")}
    assert is_benchmark_song(Path("Guns N' Roses - Sweet Child O' Mine (ver 3).gp"), keys)
    assert is_benchmark_song(Path("The Beatles - Blackbird.gpx"), keys)
    assert not is_benchmark_song(Path("Led Zeppelin - Stairway To Heaven (ver 7).gp"), keys)


def test_shipped_model_keeps_open_position_and_fingerpicking():
    model = load_model()  # guitar_tabber/data/fret_model.json
    assert model.weights["prior"] > 0 and model.string_counts
    for line in (
        ["e0", "e0", "e1", "e3", "e3", "e1", "e0", "B3", "B1", "B1", "B3"],
        ["e7", "B0", "G0"] * 3 + ["e5", "B0", "G0", "e3", "B0", "G0"],  # Spanish Romance
        ["e0", "B3", "B1", "G2", "G0", "e5", "e8", "B8", "B5", "G7", "G5", "e5"],
    ):
        assert names(decode_fingerings([[midi(p)] for p in line], model=model)) == line
    c_major = [midi(p) for p in ("A3", "D2", "G0", "B1", "e0")]
    assert names(decode_fingerings([c_major], model=model)) == ["A3+D2+G0+B1+e0"]


def test_shipped_model_keeps_a_high_lick_off_open_strings():
    lick = [[midi(p)] for p in ["D12", "D14", "G12", "B13", "B15"]]
    out = decode_fingerings(lick, model=load_model())
    assert all(p.fret >= 5 for f in out for p in f)


def test_capo_tabs_are_counted_from_the_capo(tmp_path, monkeypatch):
    pytest.importorskip("scipy")
    import benchmark.align as align
    import benchmark.train_fretter as tf

    monkeypatch.setenv("GUITAR_TABBER_DATA", str(tmp_path / "data"))
    (tmp_path / "t").mkdir()
    (tmp_path / "t" / "song.gp5").write_bytes(b"")
    # Capo 2: an open-string shape read from the nut is fret 2
    nut = _tab_notes(["e2", "B3", "G2", "B5"])
    monkeypatch.setattr(align, "read_tab", lambda path, t: (nut, {"capo", "capo:2"}))
    monkeypatch.setattr(tf, "_track_count", lambda path: 1)
    (piece,) = tf.folder_pieces(tmp_path / "t")
    assert names(piece.gold) == ["e0", "B1", "G0", "B3"]

"""Benchmark scoring, JAMS/CSV loading and texture tags (no audio needed)."""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from benchmark.datasets import load_csv, load_jams, texture  # noqa: E402
from benchmark.engines import Fretter  # noqa: E402
from benchmark.metrics import TabNote, aggregate, playability, score_track, track_metrics  # noqa: E402


def N(on, midi, s=None, f=None, dur=0.5):
    return TabNote(on, on + dur, midi, s, f)


def test_perfect_match():
    ref = [N(0.0, 64, 5, 0), N(0.5, 60, 4, 1), N(1.0, 55, 3, 0)]
    m = track_metrics(score_track(ref, ref))
    for k in ("onset_f1", "note_f1", "note_off_f1", "tab_f1", "tdr", "playable", "frame_f1", "frame_tab_f1"):
        assert m[k] == pytest.approx(1.0), k


def test_valid_alternative_fingering_keeps_pitch_and_playability():
    ref = [N(0.0, 64, 5, 0), N(0.5, 69, 5, 5)]
    est = [N(0.01, 64, 4, 5), N(0.52, 69, 4, 10)]  # same pitches, B string
    m = track_metrics(score_track(ref, est))
    assert m["note_f1"] == 1.0
    assert m["tab_f1"] == 0.0
    assert m["tdr"] == 0.0
    assert m["playable"] == 1.0


def test_tolerances():
    ref = [N(1.0, 60, 4, 1)]
    assert track_metrics(score_track(ref, [N(1.049, 60.4, 4, 1)]))["note_f1"] == 1.0
    assert track_metrics(score_track(ref, [N(1.06, 60, 4, 1)]))["note_f1"] == 0.0
    assert track_metrics(score_track(ref, [N(1.0, 61, 4, 2)]))["note_f1"] == 0.0
    octave = track_metrics(score_track(ref, [N(1.0, 72, 5, 8)]))
    assert octave["note_f1"] == 0.0 and octave["chroma_f1"] == 1.0


def test_matching_is_optimal_not_greedy():
    # A greedy closest-first match pairs ref 0 with est 1 and loses a hit
    ref = [N(1.00, 60), N(1.06, 60)]
    est = [N(0.96, 60), N(1.02, 60)]
    s = score_track(ref, est)
    assert s.note_hits == 2


def test_note_without_tab_is_a_tab_miss():
    ref = [N(0.0, 64, 5, 0), N(0.5, 60, 4, 1)]
    est = [N(0.0, 64, 5, 0), N(0.5, 60)]
    s = score_track(ref, est)
    assert (s.tab_hits, s.n_est_tab) == (1, 2)


def test_playability():
    same_string = [N(0.0, 64, 5, 0), N(0.01, 69, 5, 5)]
    stretch = [N(0.0, 45, 0, 5), N(0.0, 66, 4, 7), N(0.0, 76, 5, 12)]
    wrong_pitch = [N(0.0, 64, 5, 3)]
    ok = [N(0.0, 40, 0, 0), N(0.0, 47, 1, 2), N(0.0, 52, 2, 2), N(0.0, 56, 3, 1)]
    assert playability(same_string) == (0, 1)
    assert playability(stretch) == (0, 1)
    assert playability(wrong_pitch) == (0, 1)
    assert playability(ok) == (1, 1)


def test_aggregate_is_macro_and_skips_missing_tab():
    a = score_track([N(0, 60, 4, 1)], [N(0, 60, 4, 1)])
    b = score_track([N(0, 60), N(1, 62)], [N(0, 60)])  # pitch-only labels
    agg = aggregate([a, b])
    assert agg["note_f1"] == pytest.approx((1.0 + 2 / 3) / 2)
    assert agg["tab_f1"] == 1.0  # only track a has tab labels


def test_load_guitarset_style_jams(tmp_path):
    def ann(string, obs):
        return {"namespace": "note_midi", "annotation_metadata": {"data_source": str(string)},
                "data": [{"time": t, "duration": d, "value": v, "confidence": None} for t, d, v in obs]}

    jam = {"annotations": [ann(0, [(0.5, 1.0, 43.1)]), ann(5, [(0.0, 0.4, 64.0), (1.0, 0.4, 66.8)]),
                           {"namespace": "chord", "data": []}]}
    p = tmp_path / "00_BN1-129-Eb_comp.jams"
    p.write_text(json.dumps(jam))
    notes = load_jams(p)
    assert [(n.onset, n.string, n.fret) for n in notes] == [(0.0, 5, 0), (0.5, 0, 3), (1.0, 5, 3)]


def test_load_csv(tmp_path):
    p = tmp_path / "song.csv"
    p.write_text("onset,offset,string,fret\n0.0,0.5,5,0\n0.5,1.0,0,3\n")
    notes = load_csv(p)
    assert [n.midi for n in notes] == [64, 43]


def test_texture_tags():
    strum = [N(t + k * 0.01, 50 + k, k, 0) for t in (0, 1, 2) for k in range(5)]
    single = [N(t * 0.5, 60, 4, 1, dur=0.4) for t in range(6)]
    pick = []
    for bar in range(3):  # held bass + arpeggio on top
        pick.append(N(bar * 1.5, 40, 0, 0, dur=1.5))
        pick += [N(bar * 1.5 + k * 0.5 + 0.25, 59 + k, 4, k, dur=0.25) for k in range(3)]
    assert texture(strum) == "strum"
    assert texture(single) == "single"
    assert texture(pick) == "fingerpick"


def test_app_fretter_fills_string_and_fret():
    notes = Fretter("app")([N(0.0, 64), N(0.5, 67)])
    assert all(n.has_tab for n in notes)


def test_agrees_with_mir_eval():
    mir_eval = pytest.importorskip("mir_eval")
    import numpy as np

    rng = np.random.default_rng(1)
    hz = lambda xs: np.array([440 * 2 ** ((x.midi - 69) / 12) for x in xs])  # noqa: E731
    for _ in range(100):
        n = rng.integers(5, 40)
        on = np.sort(rng.uniform(0.5, 10, n))
        mid = rng.integers(40, 80, n) + rng.choice([0, 0, 0.3, -0.45], n)
        dur = rng.uniform(0.2, 1, n)
        ref = [TabNote(a, a + d, float(m)) for a, d, m in zip(on, dur, mid)]
        est = []
        for i in rng.integers(0, n, rng.integers(3, 40)):
            o = on[i] + rng.normal(0, 0.04)
            est.append(TabNote(o, max(o + 0.05, on[i] + dur[i] * rng.uniform(0.6, 1.3)),
                               float(round(mid[i]) + rng.choice([0, 0, 1, 12]))))
        m = track_metrics(score_track(ref, est))
        ri = np.array([[r.onset, r.offset] for r in ref])
        ei = np.array([[e.onset, e.offset] for e in est])
        tr = mir_eval.transcription
        assert m["note_f1"] == pytest.approx(tr.precision_recall_f1_overlap(ri, hz(ref), ei, hz(est), offset_ratio=None)[2])
        assert m["note_off_f1"] == pytest.approx(tr.precision_recall_f1_overlap(ri, hz(ref), ei, hz(est))[2])
        assert m["onset_f1"] == pytest.approx(tr.onset_precision_recall_f1(ri, ei)[2])


def test_guitar_pro_reader_unrolls_repeats(tmp_path):
    gp = pytest.importorskip("guitarpro")
    from guitarpro import models as m

    from benchmark.align import read_tab

    song = m.Song()
    song.tempo = 120
    track = song.tracks[0]
    first = song.measureHeaders[0]
    h2 = m.MeasureHeader(number=2, start=first.start + first.length)
    song.addMeasureHeader(h2)
    track.measures.append(m.Measure(track, h2))
    first.isRepeatOpen, first.repeatClose = True, 1  # bar 1 is played twice
    for meas, frets in zip(track.measures, [[(1, 0), (2, 1)], [(6, 3)]]):
        voice, start = meas.voices[0], meas.header.start
        for string, fret in frets:  # GP string 1 = high e; half notes
            b = m.Beat(voice, start=start, duration=m.Duration(value=2))
            b.status = m.BeatStatus.normal
            b.notes.append(m.Note(b, value=fret, string=string, type=m.NoteType.normal))
            voice.beats.append(b)
            start += b.duration.time
    path = tmp_path / "t.gp5"
    gp.write(song, str(path))
    notes, tags = read_tab(path)
    assert [(n.onset, n.string, n.fret, n.midi) for n in notes] == [
        (0.0, 5, 0, 64), (1.0, 4, 1, 60), (2.0, 5, 0, 64), (3.0, 4, 1, 60), (4.0, 0, 3, 43)]
    assert tags == set()


def test_song_tab_found_under_any_guitar_pro_extension(tmp_path):
    from benchmark.songs import _find_tab

    (tmp_path / "song.gp4").write_bytes(b"")
    assert _find_tab(tmp_path / "song.gp5") == tmp_path / "song.gp4"
    assert _find_tab(tmp_path / "other.gp5") == tmp_path / "other.gp5"  # missing stays missing
    assert _find_tab(tmp_path / "song.csv") == tmp_path / "song.csv"


def test_songs_with_missing_tab_stay_listen_and_compare(tmp_path, monkeypatch, capsys):
    from benchmark import songs

    monkeypatch.setenv("GUITAR_TABBER_DATA", str(tmp_path))
    folder = tmp_path / "songs"
    folder.mkdir()
    (folder / "a.wav").write_bytes(b"")  # already downloaded
    (folder / "songs.json").write_text(json.dumps([
        {"name": "a", "url": "x", "tab": "tabs/a.gp5", "tab_url": "https://example.org/a"}]))
    songs.fetch()
    assert "https://example.org/a" in capsys.readouterr().err
    assert not (folder / "a.csv").exists()


def test_paired_folder_ignores_archive_copies(tmp_path):
    from benchmark.datasets import _paired

    jams = {"annotations": [{"namespace": "note_midi", "annotation_metadata": {"data_source": "0"},
                             "data": [{"time": 0.0, "duration": 0.5, "value": 40, "confidence": None}]}]}
    for d in (tmp_path, tmp_path / "_archives"):
        d.mkdir(exist_ok=True)
        (d / "01.wav").write_bytes(b"")
        (d / "01.jams").write_text(json.dumps(jams))
    tracks = _paired(tmp_path, "egset12")
    assert [t.id for t in tracks] == ["01"]
    assert tracks[0].ref[0].string == 0 and tracks[0].ref[0].fret == 0


def test_babyslakh_stems_on_disk_count_despite_audio_rendered_false(tmp_path, monkeypatch):
    mido = pytest.importorskip("mido")
    yaml = pytest.importorskip("yaml")
    from benchmark.datasets import load_slakh

    monkeypatch.setenv("GUITAR_TABBER_DATA", str(tmp_path))
    track = tmp_path / "babyslakh" / "babyslakh_16k" / "Track00001"
    (track / "stems").mkdir(parents=True)
    (track / "MIDI").mkdir()
    (track / "mix.wav").write_bytes(b"")
    stems = {"S00": {"inst_class": "Guitar", "audio_rendered": False},   # rendered: file exists
             "S01": {"inst_class": "Guitar", "audio_rendered": False},   # not in the mix
             "S02": {"inst_class": "Piano", "audio_rendered": False}}
    (track / "metadata.yaml").write_text(yaml.safe_dump({"audio_dir": "stems", "midi_dir": "MIDI", "stems": stems}))
    for key, note in (("S00", 52), ("S01", 64), ("S02", 60)):
        if key != "S01":
            (track / "stems" / f"{key}.wav").write_bytes(b"")
        mid = mido.MidiFile()
        tr = mido.MidiTrack()
        mid.tracks.append(tr)
        tr += [mido.Message("note_on", note=note, velocity=90, time=0),
               mido.Message("note_off", note=note, velocity=0, time=480)]
        mid.save(track / "MIDI" / f"{key}.mid")
    tracks = load_slakh()
    assert len(tracks) == 1
    assert [n.midi for n in tracks[0].ref] == [52.0]
    assert "keys" in tracks[0].tags


def test_fetch_resumes_a_cut_off_download_and_checks_md5(tmp_path, monkeypatch):
    import hashlib
    import io

    from benchmark import datasets

    payload = bytes(range(256)) * 40
    calls = []

    class Resp(io.BytesIO):
        def __init__(self, data, status):
            super().__init__(data)
            self.status, self.headers = status, {"Content-Length": str(len(data))}

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

    def fake_urlopen(req, timeout=None):
        rng = req.headers.get("Range")
        start = int(rng.split("=")[1].rstrip("-")) if rng else 0
        calls.append(start)
        end = len(payload) if calls[1:] else 3000  # first transfer is cut off
        return Resp(payload[start:end], 206 if rng else 200)

    monkeypatch.setattr(datasets.urllib.request, "urlopen", fake_urlopen)
    dest = tmp_path / "x.zip"
    datasets._fetch("http://example.org/x.zip", dest, len(payload), hashlib.md5(payload).hexdigest())
    assert dest.read_bytes() == payload
    assert calls == [0, 3000]

    # an earlier truncated file (kept by the old downloader) is resumed, not trusted
    dest.write_bytes(payload[:1000])
    calls.clear()
    datasets._fetch("http://example.org/x.zip", dest, len(payload))
    assert dest.read_bytes() == payload and calls[0] == 1000

"""Engines, separators and fret mappers the benchmark can run. See METRICS.md."""

from __future__ import annotations

import contextlib
import hashlib
import importlib
import io
import json
import shlex
import shutil
import subprocess
import tempfile
import time
from pathlib import Path
from typing import Callable

from .datasets import Track, data_dir
from .metrics import TabNote

# Datasets each built-in engine was trained on (contaminated cells get flagged).
# basic-pitch: Bittner et al. 2022 trained on GuitarSet, iKala, MAESTRO, MedleyDB-Pitch, Slakh.
BUILTIN_TRAINED_ON = {"basic-pitch": ["guitarset", "guitarset-mix", "slakh"], "pyin": []}


def _load_attr(spec: str) -> tuple[object, Callable]:
    mod_name, _, fn_name = spec.rpartition(":")
    if not mod_name:
        raise SystemExit(f"Expected module:function, got {spec!r}")
    mod = importlib.import_module(mod_name)
    return mod, getattr(mod, fn_name)


STANDARD = (40, 45, 50, 55, 59, 64)
TUNING_MODES = "ref | standard | auto | a tuning name (eb, d, drop-d, ...) or six notes"


def resolve_tuning(mode: str, track: Track) -> tuple[tuple[int, ...] | None, int]:
    """(open strings, capo) to tab ``track`` with; open strings None = detect from the notes."""
    m = mode.strip().lower()
    if m == "ref":
        return tuple(track.tuning or STANDARD), int(track.capo or 0)
    if m == "auto":
        return None, 0
    from guitar_tabber.tuning import parse_tuning

    return parse_tuning(mode), 0


def finger(det, tuning, capo, model=None):
    """
    App fingering of DetectedNotes under (tuning, capo) from resolve_tuning.
    Returns (positions with frets counted from the nut, the tuning used).
    """
    from guitar_tabber.tab import tab_fingerings

    if tuning is None:
        from guitar_tabber.tuning import detect_tuning

        tuning, _ = detect_tuning(det, capo=capo)
    _, positions = tab_fingerings(det, tuning=tuning, capo=capo, model=model)
    return [(p.string_index, p.fret + capo) if p else None for p in positions], tuple(tuning)


def note_from_dict(d: dict, tuning=STANDARD) -> TabNote:
    onset = float(d.get("onset", d.get("time", 0.0)))
    offset = float(d["offset"]) if "offset" in d else onset + float(d.get("duration", 0.1))
    s, f = d.get("string"), d.get("fret")
    s = None if s is None else int(s)
    f = None if f is None else int(f)
    midi = d.get("midi")
    if midi is None:
        if s is None or f is None:
            raise ValueError(f"note needs midi or string+fret: {d}")
        midi = tuning[s] + f
    return TabNote(onset, offset, float(midi), s, f)


def note_to_dict(n: TabNote) -> dict:
    return {"onset": round(n.onset, 4), "offset": round(n.offset, 4), "midi": n.midi,
            "string": n.string, "fret": n.fret}


# ---------------------------------------------------------------- fret mappers

class Fretter:
    """
    Turns notes into notes with string/fret. ``app`` = guitar-tabber's own mapper.

    A plug-in is called as fn(notes) or, if it takes them, fn(notes, tuning=..., capo=...);
    its frets count from the nut. ``tuning_used`` is the tuning of the last call.
    """

    def __init__(self, spec: str = "app") -> None:
        self.spec = spec
        self.tuning_used: tuple[int, ...] = STANDARD
        if spec == "app":
            self.name = "appfret"
            self._fn = _app_fret
        elif spec.startswith("model:"):  # app decoder with a given fret model JSON (issue #92)
            from guitar_tabber.fret_decoder import load_model

            path = Path(spec[len("model:"):]).expanduser()
            if str(path) != "default" and not path.exists():
                raise SystemExit(f"fret model {path} not found")
            model = load_model("default" if str(path) == "default" else path)
            self.name = f"fret-{path.stem}"
            self._fn = lambda notes, tuning, capo: _app_fret(notes, tuning, capo, model)
        elif spec.startswith("plugin:"):
            import inspect

            mod, fn = _load_attr(spec[len("plugin:"):])
            self.name = getattr(mod, "NAME", spec.rsplit(":", 1)[-1])
            takes = "tuning" in inspect.signature(fn).parameters

            def run(notes, tuning, capo):
                tuning = tuple(tuning or STANDARD)  # auto is the app's; a plug-in gets standard
                kw = {"tuning": list(tuning), "capo": capo} if takes else {}
                out = fn([note_to_dict(n) for n in notes], **kw)
                return [note_from_dict(d, tuning) for d in out], tuning

            self._fn = run
        else:
            raise SystemExit(f"Unknown fretter {spec!r}: use 'app', 'model:PATH.json' or 'plugin:module:function'")

    def __call__(self, notes: list[TabNote], tuning=STANDARD, capo: int = 0) -> list[TabNote]:
        """``tuning`` None = detect it (app fretter only)."""
        bare = [TabNote(n.onset, n.offset, n.midi) for n in notes]
        if not bare:
            self.tuning_used = tuple(tuning or STANDARD)
            return []
        out, self.tuning_used = self._fn(bare, tuning, capo)
        return out


def _app_fret(notes: list[TabNote], tuning, capo, model=None):
    from guitar_tabber.pitch import DetectedNote

    notes = sorted(notes, key=lambda n: n.onset)
    det = [DetectedNote(n.onset, n.offset - n.onset, 440.0 * 2 ** ((n.midi - 69) / 12),
                        int(round(n.midi)), 1.0) for n in notes]
    positions, used = finger(det, tuning, capo, model)
    return [TabNote(n.onset, n.offset, n.midi, *(p if p else (None, None)))
            for n, p in zip(notes, positions)], used


# ---------------------------------------------------------------- separators

class Separator:
    """Produces one guitar stem per track, cached so every engine gets the same file."""

    def __init__(self, spec: str = "demucs:htdemucs_6s", device: str = "cpu") -> None:
        self.spec, self.device = spec, device
        kind, _, arg = spec.partition(":")
        self.kind, self.arg = kind, arg
        if kind not in ("demucs", "plugin", "stems", "cmd"):
            raise SystemExit(f"Unknown separator {spec!r}; see METRICS.md")
        safe = "".join(c if c.isalnum() or c in "-_." else "_" for c in spec)[:60]
        self.name = arg if kind == "demucs" else safe
        self.cache = data_dir() / "_stems" / safe

    def stem(self, track: Track) -> Path:
        if self.kind == "stems":
            p = Path(self.arg).expanduser() / f"{track.id}.wav"
            if not p.exists():
                raise FileNotFoundError(p)
            return p
        # Same id can name different audio (guitarset-mix per --snr, mic vs pickup),
        # so the key includes the source file's path.
        src = hashlib.sha1(str(Path(track.audio).resolve()).encode()).hexdigest()[:10]
        dest = self.cache / track.dataset.replace(":", "_") / f"{track.id}__{src}.wav"
        if dest.exists():
            return dest
        dest.parent.mkdir(parents=True, exist_ok=True)
        if self.kind == "demucs":
            from guitar_tabber.separation import separate_guitar_stem

            with tempfile.TemporaryDirectory() as tmp:
                out = separate_guitar_stem(track.audio, Path(tmp), model_name=self.arg or "htdemucs_6s",
                                           device=self.device)
                shutil.copy2(out, dest)
        elif self.kind == "plugin":
            _, fn = _load_attr(self.arg)
            fn(Path(track.audio), dest)
        else:  # cmd: template with {in} and {out}
            cmd = [a.replace("{in}", str(track.audio)).replace("{out}", str(dest)) for a in shlex.split(self.arg)]
            subprocess.run(cmd, check=True)
        if not dest.exists():
            raise FileNotFoundError(f"separator {self.spec} wrote no {dest}")
        return dest


# ---------------------------------------------------------------- engines

class Engine:
    native_tab = False  # True: the engine picks strings itself; never re-fingered unless --refret
    tuning_mode = "ref"  # see resolve_tuning; built-in engines finger with it
    tuning_used: tuple[int, ...] | None = None  # set by engines that finger notes themselves
    name: str
    trained_on: list[str]
    meta: dict

    def notes(self, track: Track, audio: Path) -> tuple[list[TabNote], float | None]:
        """Returns (notes, processing seconds or None when not measured here)."""
        raise NotImplementedError


class BuiltinEngine(Engine):
    native_tab = True

    def __init__(self, name: str) -> None:
        self.name = name
        self.trained_on = BUILTIN_TRAINED_ON[name]
        self.meta = {}
        if name == "basic-pitch":
            from guitar_tabber.polyphonic import basic_pitch_available

            if not basic_pitch_available():
                # The app would silently fall back to pyin; a benchmark must not.
                raise SystemExit("basic-pitch is not installed in this Python; cannot score it")

    def notes(self, track, audio):
        from guitar_tabber.pipeline import detect_notes_for_engine
        from guitar_tabber.tuning import DETECT_CANDIDATES, parse_tuning

        tuning, capo = resolve_tuning(self.tuning_mode, track)
        lowest = min(tuning) if tuning else min(min(parse_tuning(c)) for c in DETECT_CANDIDATES)
        t0 = time.perf_counter()
        # basic-pitch's CoreML backend prints debug lines to stdout on every
        # window; keep stdout for the report.
        with contextlib.redirect_stdout(io.StringIO()):
            det = detect_notes_for_engine(Path(audio), self.name, lowest_midi=lowest + capo)
        positions, self.tuning_used = finger(det, tuning, capo)
        secs = time.perf_counter() - t0
        return [TabNote(n.time, n.time + n.duration, float(n.midi), *(p if p else (None, None)))
                for n, p in zip(det, positions)], secs


class OracleEngine(Engine):
    """Reference notes without strings; the fretter alone decides the tab."""

    name = "oracle-fretting"
    trained_on: list[str] = []
    meta = {"note": "reference pitches and timings; measures the fret mapper only"}

    def notes(self, track, audio):
        return [TabNote(n.onset, n.offset, n.midi) for n in track.ref or []], None


class PluginEngine(Engine):
    def __init__(self, spec: str) -> None:
        mod, self._fn = _load_attr(spec)
        self.name = getattr(mod, "NAME", spec)
        self.trained_on = list(getattr(mod, "TRAINED_ON", []))
        self.meta = dict(getattr(mod, "META", {}))

    def notes(self, track, audio):
        t0 = time.perf_counter()
        out = self._fn(Path(audio))
        secs = time.perf_counter() - t0
        if isinstance(out, dict):
            out = out["notes"]
        self.tuning_used = tuple(track.tuning or STANDARD)
        return [note_from_dict(d, self.tuning_used) for d in out], secs


class PredictionsEngine(Engine):
    """DIR/<track_id>.json per track, DIR/meta.json = {name, trained_on, kept_instruments, ...}."""

    def __init__(self, folder: str) -> None:
        self.dir = Path(folder).expanduser()
        meta_path = self.dir / "meta.json"
        self.meta = json.loads(meta_path.read_text()) if meta_path.exists() else {}
        self.name = self.meta.get("name", self.dir.name)
        self.trained_on = list(self.meta.get("trained_on", []))

    def notes(self, track, audio):
        path = self.dir / f"{track.id}.json"
        if not path.exists():
            raise FileNotFoundError(f"no prediction {path}")
        data = json.loads(path.read_text())
        secs = None
        if isinstance(data, dict):
            secs = data.get("seconds")
            data = data["notes"]
        self.tuning_used = tuple(track.tuning or STANDARD)
        return [note_from_dict(d, self.tuning_used) for d in data], secs


def make_engine(spec: str) -> Engine:
    if spec in BUILTIN_TRAINED_ON:
        return BuiltinEngine(spec)
    if spec in ("oracle", "oracle-fretting"):
        return OracleEngine()
    if spec.startswith("plugin:"):
        return PluginEngine(spec[len("plugin:"):])
    if spec.startswith("predictions:"):
        return PredictionsEngine(spec[len("predictions:"):])
    raise SystemExit(f"Unknown engine {spec!r}: basic-pitch, pyin, oracle-fretting, plugin:mod:fn, predictions:DIR")

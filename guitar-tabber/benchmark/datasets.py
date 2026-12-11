"""Benchmark datasets: download, load reference notes, tag texture.

Everything lands under the data folder (``$GUITAR_TABBER_DATA`` or
``~/guitar-tabber-data``). Licences are listed in METRICS.md.
"""

from __future__ import annotations

import csv
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.request
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .metrics import TabNote

ROOT = Path(__file__).resolve().parents[1]
OPEN_STRING_MIDI = (40, 45, 50, 55, 59, 64)
AUDIO_EXTS = (".wav", ".flac", ".mp3", ".m4a", ".ogg", ".aiff")


def data_dir() -> Path:
    return Path(os.environ.get("GUITAR_TABBER_DATA", Path.home() / "guitar-tabber-data")).expanduser()


@dataclass
class Track:
    id: str
    dataset: str
    audio: Path
    ref: list[TabNote] | None  # None = no answer key (listen-and-compare only)
    tags: set[str] = field(default_factory=set)
    # Open strings without capo, low first. Reference frets count from the nut,
    # so with a capo they include it. Taken from "tuning:"/"capo:" tags (a tab's
    # own), else read off the reference notes, else standard.
    tuning: tuple[int, ...] | None = None
    capo: int | None = None

    def __post_init__(self) -> None:
        if self.tuning is None:
            spec = next((t.split(":", 1)[1] for t in self.tags if t.startswith("tuning:")), None)
            if spec is not None:
                from guitar_tabber.tuning import parse_tuning

                self.tuning = parse_tuning(spec)
            else:
                self.tuning = infer_tuning(self.ref or [])
        if self.capo is None:
            self.capo = next((int(t.split(":", 1)[1]) for t in self.tags if t.startswith("capo:")), 0)


def infer_tuning(ref: list[TabNote]) -> tuple[int, ...]:
    """
    Open strings implied by reference notes that carry string and fret
    (midi - fret, the most common value per string). A string the reference
    never plays is shifted like its nearest played string (D standard stays
    D standard, drop D keeps its upper strings).
    """
    from collections import Counter

    seen: dict[int, Counter] = {}
    for n in ref:
        if n.has_tab and 0 <= n.string < 6:
            seen.setdefault(n.string, Counter())[int(round(n.midi)) - n.fret] += 1
    if not seen:
        return OPEN_STRING_MIDI
    offsets = {s: c.most_common(1)[0][0] - OPEN_STRING_MIDI[s] for s, c in seen.items()}
    def shift(s: int) -> int:
        if s in offsets:
            return offsets[s]
        return offsets[min(offsets, key=lambda o: (abs(o - s), -o))]

    return tuple(OPEN_STRING_MIDI[s] + shift(s) for s in range(6))


# ---------------------------------------------------------------- downloading

ZENODO = {
    "guitarset": ("3371780", ["annotation.zip", "audio_mono-mic.zip"]),
    "guitarset-pickup": ("3371780", ["audio_mono-pickup_mix.zip"]),
    "egset12": ("11406378", None),  # None = every file of the record
    "babyslakh": ("4603870", ["babyslakh_16k.tar.gz"]),
    "musdb18": ("1117372", ["musdb18.zip"]),
}


def _md5(path: Path) -> str:
    h = hashlib.md5()
    with open(path, "rb") as f:
        while chunk := f.read(1 << 22):
            h.update(chunk)
    return h.hexdigest()


def _fetch(url: str, dest: Path, size: int | None = None, md5: str | None = None, retries: int = 5) -> None:
    """Download ``url`` to ``dest``, resuming a cut-off transfer, and check size/md5.

    Zenodo drops long transfers now and then; urllib just sees EOF, so without
    the size check a truncated archive would be kept (MUSDB18 came down 4.0 of
    4.7 GB and failed later as "not a zip file").
    """
    tmp = dest.with_suffix(dest.suffix + ".part")
    if dest.exists():
        if size is None or dest.stat().st_size == size:
            print(f"  have {dest.name}")
            return
        print(f"  {dest.name} is {dest.stat().st_size} of {size} bytes: resuming", file=sys.stderr)
        dest.rename(tmp)
    print(f"  downloading {url}")
    for attempt in range(retries):
        done = tmp.stat().st_size if tmp.exists() else 0
        if size is not None and done >= size:
            break
        req = urllib.request.Request(url, headers={"Range": f"bytes={done}-"} if done else {})
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                if done and resp.status != 206:  # server ignored the range: start over
                    done = 0
                total = size or (done + int(resp.headers.get("Content-Length") or 0))
                with open(tmp, "ab" if done else "wb") as out:
                    while chunk := resp.read(1 << 20):
                        out.write(chunk)
                        done += len(chunk)
                        if total:
                            print(f"\r  {done / total:6.1%} of {total / 1e6:.0f} MB", end="", file=sys.stderr)
            print(file=sys.stderr)
            if size is None or done >= size:
                break
            print(f"  transfer cut off at {done / 1e6:.0f} MB; resuming", file=sys.stderr)
        except OSError as exc:  # URLError, timeouts, resets
            print(f"\n  {type(exc).__name__}: {exc}; retrying ({attempt + 1}/{retries})", file=sys.stderr)
            time.sleep(min(60, 5 * 2 ** attempt))
    got = tmp.stat().st_size if tmp.exists() else 0
    if size is not None and got != size:
        raise SystemExit(f"{dest.name}: got {got} of {size} bytes after {retries} tries; run download again to resume")
    if md5 and _md5(tmp) != md5:
        tmp.unlink()
        raise SystemExit(f"{dest.name}: md5 mismatch, deleted; run download again")
    tmp.rename(dest)


def _unpack(archive: Path, into: Path) -> None:
    marker = into / f".unpacked-{archive.name}"
    if marker.exists():
        return
    print(f"  unpacking {archive.name}")
    into.mkdir(parents=True, exist_ok=True)
    if archive.suffix == ".zip":
        with zipfile.ZipFile(archive) as z:
            z.extractall(into)
    elif archive.name.endswith((".tar.gz", ".tgz")):
        with tarfile.open(archive) as t:
            t.extractall(into, filter="data")
    else:
        return
    marker.touch()


def download(name: str) -> Path:
    """Download and unpack a dataset; returns its folder."""
    record, names = ZENODO[name]
    folder = data_dir() / name.split("-")[0]
    folder.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(f"https://zenodo.org/api/records/{record}") as r:
        files = {f["key"]: f for f in json.load(r)["files"]}
    for key in names or sorted(files):
        meta = files.get(key, {})
        url = meta.get("links", {}).get("self") or f"https://zenodo.org/records/{record}/files/{key}?download=1"
        checksum = str(meta.get("checksum", ""))
        dest = folder / "_archives" / key
        if (folder / f".unpacked-{key}").exists() or (folder / key).exists():
            print(f"  have {key}")  # already unpacked: archive may have been deleted
            continue
        dest.parent.mkdir(exist_ok=True)
        _fetch(url, dest, meta.get("size"), checksum[4:] if checksum.startswith("md5:") else None)
        if dest.suffix in (".zip", ".gz", ".tgz"):
            _unpack(dest, folder)
        else:
            shutil.copy2(dest, folder / key)
    return folder


# ---------------------------------------------------------------- texture tags

def texture(notes: list[TabNote]) -> str:
    """Tag a reference as 'strum', 'single' (one line) or 'fingerpick'. See METRICS.md."""
    if not notes:
        return "single"
    notes = sorted(notes, key=lambda n: n.onset)
    onsets = np.array([n.onset for n in notes])
    strummed = np.zeros(len(notes), bool)
    for i in range(len(notes)):
        j = np.searchsorted(onsets, onsets[i] + 0.06, "right")
        group = notes[i:j]
        strings = {n.string if n.string is not None else round(n.midi) for n in group}
        if len(strings) >= 3:
            strummed[i:j] = True
    if strummed.mean() >= 0.4:
        return "strum"
    edges = sorted({n.onset for n in notes} | {n.offset for n in notes})
    sounding = poly = 0.0
    for a, b in zip(edges, edges[1:]):
        mid = (a + b) / 2
        k = sum(1 for n in notes if n.onset <= mid < n.offset)
        if k:
            sounding += b - a
            if k >= 2:
                poly += b - a
    return "single" if sounding == 0 or poly / sounding < 0.25 else "fingerpick"


def _tagged(track: Track) -> Track:
    if track.ref:
        track.tags.add(texture(track.ref))
    return track


# ---------------------------------------------------------------- JAMS / CSV

def _observations(ann: dict) -> list[dict]:
    data = ann.get("data", [])
    if isinstance(data, dict):  # very old JAMS: dict of lists
        return [dict(zip(data, vals)) for vals in zip(*data.values())]
    return data


def load_jams(path: Path, tuning=OPEN_STRING_MIDI) -> list[TabNote]:
    """GuitarSet-style JAMS: one note_midi annotation per string, data_source = '0'..'5'."""
    jam = json.loads(Path(path).read_text())
    notes: list[TabNote] = []
    anns = [a for a in jam.get("annotations", []) if a.get("namespace") in ("note_midi", "note_hz")]
    for ann in anns:
        src = str(ann.get("annotation_metadata", {}).get("data_source", "")).strip()
        string = int(src) if src.isdigit() and int(src) < 6 else None
        for ob in _observations(ann):
            midi = float(ob["value"])
            if ann["namespace"] == "note_hz":
                midi = 69 + 12 * np.log2(midi / 440.0)
            t, d = float(ob["time"]), float(ob["duration"])
            fret = None
            if string is not None:
                fret = int(round(midi)) - tuning[string]
                if not 0 <= fret <= 24:
                    string, fret = None, None
            notes.append(TabNote(t, t + d, midi, string, fret))
    return sorted(notes, key=lambda n: (n.onset, n.midi))


def load_csv(path: Path, tuning=OPEN_STRING_MIDI) -> list[TabNote]:
    """Columns: onset, offset, and midi and/or string+fret (string 0 = low string, frets from the nut)."""
    notes = []
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            s = row.get("string", "").strip()
            fr = row.get("fret", "").strip()
            string = int(s) if s else None
            fret = int(fr) if fr else None
            m = row.get("midi", "").strip()
            midi = float(m) if m else tuning[string] + fret
            notes.append(TabNote(float(row["onset"]), float(row["offset"]), midi, string, fret))
    return sorted(notes, key=lambda n: (n.onset, n.midi))


# ---------------------------------------------------------------- loaders

GUITARSET_STYLES = {"BN": "bossa", "Funk": "funk", "Jazz": "jazz", "Rock": "rock", "SS": "singer-songwriter"}


def _split_ok(player: str, split: str) -> bool:
    return split == "all" or (split == "test") == (player == "05")


def load_guitarset(split: str, audio: str = "mic") -> list[Track]:
    root = data_dir() / "guitarset"
    jams = sorted(root.rglob("*.jams"))
    if not jams:
        raise SystemExit(f"GuitarSet not found under {root}. Run: python -m benchmark download guitarset")
    wavs = {p.name: p for p in root.rglob(f"*_{audio}.wav")}
    tracks = []
    for j in jams:
        tid = j.stem
        player, stk, mode = tid.split("_")[:3]
        if not _split_ok(player, split):
            continue
        wav = wavs.get(f"{tid}_{audio}.wav")
        if wav is None:
            continue
        style = GUITARSET_STYLES.get(stk.split("-")[0][:-1], "other")
        tracks.append(_tagged(Track(tid, "guitarset", wav, load_jams(j), {mode, style})))
    if not tracks:
        raise SystemExit(f"No GuitarSet audio ('*_{audio}.wav') under {root}")
    return tracks


def _ffmpeg_stream(src: Path, index: int) -> np.ndarray:
    out = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(src), "-map", f"0:a:{index}", "-ac", "1",
         "-ar", "44100", "-f", "f32le", "-"],
        check=True, capture_output=True,
    ).stdout
    return np.frombuffer(out, np.float32)


def _musdb_backings() -> list[Path]:
    """MUSDB18 test songs as drums + bass + vocals (the 'other' stem can hold guitar)."""
    root = data_dir() / "musdb18"
    stems = sorted(root.rglob("test/*.stem.mp4")) or sorted(root.rglob("*.stem.mp4"))
    if not stems:
        raise SystemExit(f"MUSDB18 not found under {root}. Run: python -m benchmark download musdb18")
    cache = root / "_backing"
    cache.mkdir(exist_ok=True)
    out = []
    import soundfile as sf

    for s in stems:
        dest = cache / (s.name.replace(".stem.mp4", "") + ".wav")
        if not dest.exists():
            print(f"  decoding backing {dest.stem}", file=sys.stderr)
            parts = [_ffmpeg_stream(s, k) for k in (1, 2, 4)]  # drums, bass, vocals
            n = min(map(len, parts))
            sf.write(dest, sum(p[:n] for p in parts), 44100)
        out.append(dest)
    return out


def load_guitarset_mix(split: str, snr_db: float = 0.0, audio: str = "mic") -> list[Track]:
    """GuitarSet over MUSDB18 backing at guitar-to-backing ratio ``snr_db``; same track ids."""
    import librosa
    import soundfile as sf

    clean = load_guitarset(split, audio)
    backings = _musdb_backings()
    out_dir = data_dir() / "guitarset-mix" / f"{audio}-snr{snr_db:+g}"
    out_dir.mkdir(parents=True, exist_ok=True)
    tracks = []
    for t in clean:
        # Stable per track, whatever the split: the same id always gets the same backing
        k = int(hashlib.sha1(t.id.encode()).hexdigest(), 16)
        back = backings[k % len(backings)]
        dest = out_dir / f"{t.id}.wav"
        if not dest.exists():
            g, _ = librosa.load(t.audio, sr=44100, mono=True)
            info = sf.info(back)
            start = min(int(30 * 44100), max(0, info.frames - len(g)))
            b, _ = sf.read(back, start=start, frames=len(g), dtype="float32")
            b = np.pad(b, (0, len(g) - len(b)))
            rms = lambda x: float(np.sqrt(np.mean(x ** 2)) + 1e-9)  # noqa: E731
            b *= rms(g) / rms(b) / (10 ** (snr_db / 20))
            mix = g + b
            sf.write(dest, mix / max(1.0, float(np.abs(mix).max()) / 0.99), 44100)
        tags = set(t.tags) | {"mix", f"backing:{back.stem}"}
        tracks.append(Track(t.id, "guitarset-mix", dest, t.ref, tags))
    return tracks


KEYS_CLASSES = {"Piano", "Organ", "Chromatic Percussion", "Synth Lead", "Synth Pad"}


def _midi_notes(path: Path) -> list[TabNote]:
    import mido

    notes, active, t = [], {}, 0.0
    for msg in mido.MidiFile(str(path)):
        t += msg.time
        if msg.type == "note_on" and msg.velocity > 0:
            active.setdefault((msg.channel, msg.note), []).append(t)
        elif msg.type in ("note_off", "note_on"):
            starts = active.get((msg.channel, msg.note))
            if starts:
                notes.append(TabNote(starts.pop(0), t, float(msg.note)))
    return notes


def load_slakh() -> list[Track]:
    import yaml

    root = data_dir() / "babyslakh"
    metas = sorted(root.rglob("metadata.yaml"))
    if not metas:
        raise SystemExit(f"Slakh not found under {root}. Run: python -m benchmark download babyslakh")
    tracks = []
    for meta_path in metas:
        folder = meta_path.parent
        meta = yaml.safe_load(meta_path.read_text())
        audio_dir = folder / meta.get("audio_dir", "stems")

        def in_mix(key: str, info: dict) -> bool:
            # BabySlakh writes audio_rendered: false for every stem even though the
            # stems were rendered into mix.wav, so a stem file on disk wins.
            if any((audio_dir / f"{key}{ext}").exists() for ext in (".wav", ".flac")):
                return True
            return bool(info.get("audio_rendered", False)) and not audio_dir.is_dir()

        stems = {k: v for k, v in meta.get("stems", {}).items() if in_mix(k, v)}
        guitar = [k for k, v in stems.items() if v.get("inst_class") == "Guitar"]
        mix = folder / "mix.wav"
        if not guitar or not mix.exists():
            continue
        ref = []
        for k in guitar:
            midi = folder / meta.get("midi_dir", "MIDI") / f"{k}.mid"
            if midi.exists():
                ref += _midi_notes(midi)
        tags = {"mix"}
        if any(v.get("inst_class") in KEYS_CLASSES for v in stems.values()):
            tags.add("keys")
        tracks.append(_tagged(Track(folder.name, "slakh", mix, sorted(ref, key=lambda n: n.onset), tags)))
    return tracks


def _paired(folder: Path, dataset: str) -> list[Track]:
    tracks = []
    # Skip our own bookkeeping folders (_archives keeps a copy of every downloaded
    # file, so EGSet12 would otherwise list each track twice).
    audios = (p for p in folder.rglob("*") if p.suffix.lower() in AUDIO_EXTS
              and not any(part.startswith("_") for part in p.relative_to(folder).parent.parts))
    for audio in sorted(audios):
        ref = None
        # Optional <name>.tuning: a tuning name or six notes ("D2 A2 D3 G3 B3 E4"),
        # and optionally "capo N" on a second line. Labels are standard otherwise.
        tuning, tags = OPEN_STRING_MIDI, set()
        side = audio.with_suffix(".tuning")
        if side.exists():
            from guitar_tabber.tuning import parse_tuning, tuning_name

            lines = [x.strip() for x in side.read_text().splitlines() if x.strip()]
            tuning = parse_tuning(lines[0])
            tags.add(f"tuning:{tuning_name(tuning) or ','.join(map(str, tuning))}")
            capo = next((int(x.split()[1]) for x in lines[1:] if x.lower().startswith("capo")), 0)
            if capo:
                tags |= {"capo", f"capo:{capo}"}
        for ext, loader in ((".jams", load_jams), (".csv", load_csv)):
            label = audio.with_suffix(ext)
            if label.exists():
                ref = loader(label, tuning)
        if ref is None:
            tags.add("unscored")
        tracks.append(_tagged(Track(audio.stem, dataset, audio, ref, tags)))
    return tracks


def load_egset12() -> list[Track]:
    root = data_dir() / "egset12"
    tracks = [t for t in _paired(root, "egset12") if t.ref is not None]
    if not tracks:
        raise SystemExit(f"EGSet12 not found under {root}. Run: python -m benchmark download egset12")
    for t in tracks:
        t.tags.add("electric")
    return tracks


def load_synthetic() -> list[Track]:
    sys.path.insert(0, str(ROOT / "tests"))
    from evaluate_accuracy import GUITARS, render  # noqa: E402
    from reference_songs import SONGS  # noqa: E402

    tracks = []
    for song in SONGS:
        ref = [TabNote(n.time, n.time + n.duration, float(n.midi), n.string_index, n.fret) for n in song.notes]
        for guitar in GUITARS:
            tracks.append(_tagged(Track(f"{song.name}_{guitar}", "synthetic", render(song, guitar), ref, {guitar})))
    return tracks


DATASETS = ("synthetic", "guitarset", "guitarset-mix", "slakh", "egset12", "songs", "custom:DIR")


def load(name: str, split: str = "all", *, snr_db: float = 0.0, audio: str = "mic") -> list[Track]:
    if name == "synthetic":
        return load_synthetic()
    if name == "guitarset":
        return load_guitarset(split, audio)
    if name == "guitarset-mix":
        return load_guitarset_mix(split, snr_db, audio)
    if name == "slakh":
        return load_slakh()
    if name == "egset12":
        return load_egset12()
    if name == "songs" or name.startswith("songs:"):
        from .songs import load_songs

        return load_songs(name.split(":", 1)[1] if ":" in name else None)
    if name.startswith("custom:"):
        folder = Path(name.split(":", 1)[1]).expanduser()
        return _paired(folder, f"custom:{folder.name}")
    raise SystemExit(f"Unknown dataset {name!r}; choose from {', '.join(DATASETS)}")

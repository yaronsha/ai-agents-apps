"""python -m benchmark {download,tracks,run,report,songs,align-check,train-fretter}. See benchmark/METRICS.md."""

from __future__ import annotations

import argparse
import json
import platform
import subprocess
import sys
import traceback
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from . import datasets  # noqa: E402
from .engines import TUNING_MODES, Fretter, Separator, make_engine, note_to_dict, resolve_tuning  # noqa: E402
from .metrics import TabNote, score_track  # noqa: E402
from .report import render_report  # noqa: E402
from .train_fretter import add_parser as add_train_fretter  # noqa: E402

DEFAULT_OUT = ROOT / "benchmark" / "results"


def _safe(s: str) -> str:
    return "".join(c if c.isalnum() or c in "-_.+" else "_" for c in s)[:80]


def _git_commit() -> str:
    try:
        return subprocess.run(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, capture_output=True,
                              text=True, check=True).stdout.strip()
    except Exception:
        return "unknown"


def _duration(path: Path) -> float:
    import soundfile as sf

    try:
        return float(sf.info(str(path)).duration)
    except Exception:
        import librosa

        return float(librosa.get_duration(path=str(path)))


def _select(args) -> list[datasets.Track]:
    tracks = datasets.load(args.dataset, args.split, snr_db=args.snr, audio=args.guitarset_audio)
    if args.only:
        tracks = [t for t in tracks if any(o in t.id for o in args.only)]
    if args.tag:
        tracks = [t for t in tracks if set(args.tag) <= t.tags]
    if args.limit:
        tracks = tracks[: args.limit]
    return tracks


def _ascii_tab(notes: list[TabNote], tuning=None) -> str:
    from guitar_tabber.tab import format_ascii_tab
    from guitar_tabber.tuning import STANDARD, describe, string_labels

    tuning = tuple(tuning or STANDARD)

    frames: list[dict[int, int]] = []
    start = None
    for n in sorted((n for n in notes if n.has_tab), key=lambda n: n.onset):
        if start is None or n.onset - start > 0.05:
            frames.append({})
            start = n.onset
        frames[-1].setdefault(n.string, n.fret)
    return f"Tuning: {describe(tuning)} (frets from the nut)\n" + format_ascii_tab(frames, labels=string_labels(tuning))


def cmd_download(args) -> int:
    for name in args.names:
        print(f"{name}:")
        print(f"  -> {datasets.download(name)}")
    return 0


def cmd_tracks(args) -> int:
    sep = Separator(args.separator, args.device) if args.input == "stem" else None
    for t in _select(args):
        audio = sep.stem(t) if sep else t.audio
        print(f"{t.id}\t{audio}\t{','.join(sorted(t.tags))}")
    return 0


def cmd_run(args) -> int:
    tracks = _select(args)
    if not tracks:
        print("No tracks selected.", file=sys.stderr)
        return 1
    fretter = Fretter(args.fretter)
    inputs = ["mix", "stem"] if args.input == "both" else [args.input]
    sep = Separator(args.separator, args.device) if "stem" in inputs else None
    out_dir = Path(args.out)
    written = []
    for spec in args.engine:
        engine = make_engine(spec)
        engine.tuning_mode = args.tuning
        for inp in inputs:
            label = engine.name
            rows = []
            used_fretter = False
            for k, t in enumerate(tracks, 1):
                row = {"id": t.id, "tags": sorted(t.tags)}
                try:
                    audio = sep.stem(t) if inp == "stem" else t.audio
                    engine.tuning_used = None
                    notes, secs = engine.notes(t, audio)
                    tuning = engine.tuning_used or tuple(t.tuning)
                    fill = not args.no_fill_tab and not engine.native_tab and not all(n.has_tab for n in notes)
                    if args.refret or fill:
                        notes = fretter(notes, *resolve_tuning(args.tuning, t))
                        tuning = fretter.tuning_used
                        used_fretter = True
                    row["tuning"] = list(tuning)
                    row["seconds"] = secs
                    row["duration"] = _duration(audio)
                    if t.ref is not None:
                        row["score"] = score_track(t.ref, notes, tuning).to_dict()
                    else:  # listen-and-compare: keep the notes, write the tab
                        row["notes"] = [note_to_dict(n) for n in notes]
                        tab_dir = out_dir / "tabs" / _safe(t.id)
                        tab_dir.mkdir(parents=True, exist_ok=True)
                        (tab_dir / f"{_safe(label)}__{inp}.txt").write_text(_ascii_tab(notes, tuning) + "\n")
                    notes_dir = out_dir / "notes" / _safe(f"{t.dataset}__{inp}__{label}")
                    notes_dir.mkdir(parents=True, exist_ok=True)
                    (notes_dir / f"{_safe(t.id)}.json").write_text(json.dumps([note_to_dict(n) for n in notes]))
                except Exception as exc:  # one bad track must not sink the run
                    row["error"] = f"{type(exc).__name__}: {exc}"
                    if args.verbose:
                        traceback.print_exc()
                rows.append(row)
                status = row.get("error") or ""
                print(f"[{label} / {inp}] {k}/{len(tracks)} {t.id} {status}", file=sys.stderr)
            if used_fretter:
                label = f"{engine.name}+{fretter.name}"
            if args.tuning.strip().lower() != "ref":
                label = f"{label}@{args.tuning.strip().replace(' ', '-')}"
            result = {
                "engine": label,
                "engine_spec": spec,
                "trained_on": engine.trained_on,
                "engine_meta": engine.meta,
                "dataset": tracks[0].dataset,
                "split": args.split,
                "input": inp if inp == "mix" else f"stem:{sep.name}",
                "fretter": fretter.spec if used_fretter else None,
                "tuning_mode": args.tuning,
                "machine": f"{platform.system()} {platform.machine()} {platform.processor()}".strip(),
                "commit": _git_commit(),
                "created": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                "tracks": rows,
            }
            name = _safe(f"{result['dataset']}__{args.split}__{result['input']}__{label}") + ".json"
            out_dir.mkdir(parents=True, exist_ok=True)
            (out_dir / name).write_text(json.dumps(result, indent=1))
            written.append(out_dir / name)
            print(f"wrote {out_dir / name}", file=sys.stderr)
    print(render_report([json.loads(p.read_text()) for p in written]))
    return 0


def cmd_report(args) -> int:
    files = [Path(p) for p in args.files] or sorted(Path(args.out).glob("*.json"))
    text = render_report([json.loads(p.read_text()) for p in files], by=args.by)
    print(text)
    if args.write:
        Path(args.write).write_text(text + "\n")
    return 0


def cmd_songs(args) -> int:
    from .songs import fetch

    fetch(args.manifest, realign=args.realign)
    return 0


def cmd_align_check(args) -> int:
    """Warp synthetic tunes in time, align their tabs back, report timing error."""
    import numpy as np

    sys.path.insert(0, str(ROOT / "tests"))
    from evaluate_accuracy import render  # noqa: E402
    from reference_songs import SONGS, RefNote, RefSong  # noqa: E402

    from .align import align

    def warp(t):
        return 1.5 + 1.12 * t + 0.15 * np.sin(t / 2)  # late start, slower, rubato

    print("| tune | onsets within 50 ms | median error (ms) |\n|---|---:|---:|")
    for song in SONGS:
        warped = RefSong(song.name + "_warped", song.bpm, tuple(
            RefNote(float(warp(n.time)), float(warp(n.time + n.duration) - warp(n.time)), n.string_index, n.fret)
            for n in song.notes))
        nominal = [TabNote(n.time, n.time + n.duration, float(n.midi), n.string_index, n.fret) for n in song.notes]
        out, _ = align(nominal, render(warped, "steel"))
        err = np.abs(np.sort([n.onset for n in out]) - np.sort([warp(n.time) for n in song.notes]))
        print(f"| {song.name} | {np.mean(err <= 0.05):.2f} | {np.median(err) * 1000:.0f} |")
    return 0


def build_parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="python -m benchmark", description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)

    d = sub.add_parser("download", help="download + unpack datasets into $GUITAR_TABBER_DATA")
    d.add_argument("names", nargs="+", choices=sorted(datasets.ZENODO))
    d.set_defaults(func=cmd_download)

    def track_args(p):
        p.add_argument("--dataset", default="synthetic", help=", ".join(datasets.DATASETS))
        p.add_argument("--split", default="all", choices=("all", "dev", "test"))
        p.add_argument("--snr", type=float, default=0.0, help="guitarset-mix guitar-to-backing dB")
        p.add_argument("--guitarset-audio", default="mic", choices=("mic", "mix"),
                       help="GuitarSet mono mic or mono pickup mix")
        p.add_argument("--only", action="append", help="keep track ids containing this (repeatable)")
        p.add_argument("--tag", action="append", help="keep tracks with this tag, e.g. fingerpick")
        p.add_argument("--limit", type=int)
        p.add_argument("--input", default="mix", choices=("mix", "stem", "both"))
        p.add_argument("--separator", default="demucs:htdemucs_6s",
                       help="demucs:MODEL | plugin:mod:fn(in_wav,out_wav) | stems:DIR | cmd:'tool {in} {out}'")
        p.add_argument("--device", default="cpu", help="Demucs device: cpu, mps, cuda")

    t = sub.add_parser("tracks", help="list track_id, audio path, tags (for external engines)")
    track_args(t)
    t.set_defaults(func=cmd_tracks)

    r = sub.add_parser("run", help="score engines and print the comparison table")
    track_args(r)
    r.add_argument("--engine", action="append", required=True,
                   help="basic-pitch | pyin | oracle-fretting | plugin:mod:fn | predictions:DIR (repeatable)")
    r.add_argument("--fretter", default="app", help="app | model:PATH.json (fret decoder model) | plugin:mod:fn(notes) -> notes with string/fret")
    r.add_argument("--refret", action="store_true", help="re-finger every engine's notes with --fretter")
    r.add_argument("--no-fill-tab", action="store_true", help="leave pitch-only output without string/fret")
    r.add_argument("--tuning", default="ref",
                   help=f"tuning to tab with: {TUNING_MODES}. ref (default) = each track's own (from its tab)")
    r.add_argument("--out", default=str(DEFAULT_OUT))
    r.add_argument("-v", "--verbose", action="store_true")
    r.set_defaults(func=cmd_run)

    so = sub.add_parser("songs", help="download songs from the song list and align their tabs")
    so.add_argument("--manifest", help="song list JSON (default $GUITAR_TABBER_DATA/songs/songs.json)")
    so.add_argument("--realign", action="store_true")
    so.set_defaults(func=cmd_songs)

    ac = sub.add_parser("align-check", help="measure tab-to-audio alignment error on warped synthetic tunes")
    ac.set_defaults(func=cmd_align_check)

    rep = sub.add_parser("report", help="comparison table from saved results")
    rep.add_argument("files", nargs="*")
    rep.add_argument("--out", default=str(DEFAULT_OUT))
    rep.add_argument("--by", action="append", help="extra tags to break out, e.g. bossa")
    rep.add_argument("--write", help="also write the markdown here")
    rep.set_defaults(func=cmd_report)

    add_train_fretter(sub)
    return ap


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.cmd == "run" and args.input == "both" and args.dataset in ("guitarset", "synthetic", "egset12"):
        print("note: --input both on a solo-guitar dataset mostly measures separation damage", file=sys.stderr)
    return args.func(args)

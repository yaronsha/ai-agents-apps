"""
Learn the fret decoder's weights from real tabs (issue #92).

    python -m benchmark train-fretter                 # cross-validate by player only
    python -m benchmark train-fretter --no-cv --out /tmp/m.json   # train and save
    # the shipped model (guitar_tabber/data/fret_model.json) was built with:
    python -m benchmark train-fretter --no-guitarset --tabs ~/guitar-tabber-data/train-tabs \
        --epochs 0 --fix prior=0.5 --fix open_up=1.2 --out guitar_tabber/data/fret_model.json

Training data: GuitarSet's hexaphonic annotations, which give the string of
every note as really played. Player 05 is the benchmark's test split, so it is
never used here. Cross-validation leaves one of players 00-04 out at a time.
Extra tab folders (JAMS or CSV with string/fret, see datasets.load_csv) can be
added with --tabs DIR.

Method: count where each pitch is played (the "prior" feature), then tune all
feature weights with an averaged structured perceptron: decode a window of
frames, and when the decoded strings differ from the tab, move the weights
toward the tab's path (the best hand positions for the tab's fingerings) and
away from the decoded one.
"""

from __future__ import annotations

import json
import random
import re
import sys
import time
from dataclasses import dataclass
from pathlib import Path
from typing import NamedTuple

import numpy as np

from guitar_tabber.fret_decoder import (
    DEFAULT_MODEL_PATH,
    FEATURES,
    FretModel,
    build_lattice,
    path_features,
    viterbi,
)
from guitar_tabber.fretboard import MAX_FRET, OPEN_STRING_MIDI, FretPosition

from . import datasets
from .metrics import CHORD_WINDOW, TabNote

WINDOW = 32  # frames per training example
PLAYERS = ("00", "01", "02", "03", "04")


class _Note(NamedTuple):  # what tab._silences reads
    time: float
    duration: float
    midi: int


@dataclass
class Piece:
    """One track's tab as frames of simultaneous notes."""

    id: str
    group: str  # cross-validation group (GuitarSet player, or the tab folder)
    tags: set
    frames: list[list[int]]
    gold: list[tuple[FretPosition, ...]]
    silences: list[float]


def piece_from_notes(tid: str, group: str, tags: set, notes: list[TabNote]) -> Piece | None:
    # Frets past MAX_FRET (some tabs write harmonics or 27+ fret necks) can't be decoded
    tabbed = sorted((n for n in notes if n.has_tab and 0 <= n.fret <= MAX_FRET),
                    key=lambda n: (n.onset, n.string))
    clusters: list[list[TabNote]] = []
    for n in tabbed:
        if clusters and n.onset - clusters[-1][0].onset <= CHORD_WINDOW:
            clusters[-1].append(n)
        else:
            clusters.append([n])
    if not clusters:
        return None
    frames, gold, simple = [], [], []
    for c in clusters:
        seen: dict[int, FretPosition] = {}
        for n in c:
            m = OPEN_STRING_MIDI[n.string] + n.fret
            seen.setdefault(m, FretPosition(n.string, n.fret, m))
        frames.append(sorted(seen))
        gold.append(tuple(seen[m] for m in sorted(seen)))
        simple.append([_Note(n.onset, n.offset - n.onset, OPEN_STRING_MIDI[n.string] + n.fret) for n in c])
    from guitar_tabber.tab import _silences

    return Piece(tid, group, tags, frames, gold, _silences(simple, list(gold)))


def guitarset_pieces(players=PLAYERS) -> list[Piece]:
    root = datasets.data_dir() / "guitarset"
    jams = sorted(root.rglob("*.jams"))
    if not jams:
        raise SystemExit(f"GuitarSet annotations not found under {root}")
    out = []
    for j in jams:
        player, stk, mode = j.stem.split("_")[:3]
        if player not in players:
            continue
        notes = datasets.load_jams(j)
        style = datasets.GUITARSET_STYLES.get(stk.split("-")[0][:-1], "other")
        p = piece_from_notes(j.stem, player, {mode, style, datasets.texture(notes)}, notes)
        if p:
            out.append(p)
    return out


GP_SUFFIXES = (".gp3", ".gp4", ".gp5", ".gtp", ".gp", ".gpx")


def _squash(s: str) -> str:
    s = re.sub(r"\(ver \d+\)", "", s.lower())
    return re.sub(r"[^a-z0-9]", "", s)


def _benchmark_song_keys() -> set[str]:
    """
    Tabs of the benchmark's songs must never be trained on (they are the unseen
    test). Song files are named artist-title, so the key is the stem without its
    first word: "gnr-sweet-child-o-mine" -> "sweetchildomine", which also matches
    a download named "Guns N' Roses - Sweet Child O' Mine (ver 3).gp".
    """
    tabs = datasets.data_dir() / "songs" / "tabs"
    if not tabs.exists():
        return set()
    keys = set()
    for p in tabs.glob("*"):
        words = re.split(r"[^a-z0-9]+", p.stem.lower())
        keys.add(_squash("".join(words[1:]) if len(words) > 1 else p.stem))
    return {k for k in keys if len(k) >= 5}


def is_benchmark_song(path: Path, keys: set[str]) -> bool:
    name = _squash(path.stem)
    return any(k in name for k in keys)


def _track_count(path: Path) -> int:
    try:
        if path.suffix.lower() in (".gp", ".gpx"):
            import xml.etree.ElementTree as ET

            from .align import gpif_xml

            return len(list(ET.fromstring(gpif_xml(path)).find("Tracks")))
        import guitarpro

        return len(guitarpro.parse(str(path)).tracks)
    except Exception as exc:
        print(f"  {path.name}: unreadable ({type(exc).__name__}: {exc})", file=sys.stderr)
        return 0


def folder_pieces(folder: Path) -> list[Piece]:
    """
    Every tab in a folder: JAMS, CSV with string/fret, or Guitar Pro (each
    6-string guitar track is one piece; timing comes from the tab's tempo).
    """
    from .align import read_tab

    folder = folder.expanduser()
    skip = _benchmark_song_keys()
    out = []
    files = [f for f in sorted(folder.rglob("*")) if f.suffix.lower() in GP_SUFFIXES + (".csv", ".jams")]
    for i, f in enumerate(files):
        suffix = f.suffix.lower()
        group = f"{folder.name}:{i % 5}"  # five cross-validation folds per folder, whole files
        if is_benchmark_song(f, skip):
            print(f"  skip {f.name}: it is a benchmark song", file=sys.stderr)
            continue
        parts: list[tuple[str, list[TabNote]]] = []
        if suffix == ".jams":
            parts = [(f.stem, datasets.load_jams(f))]
        elif suffix == ".csv":
            parts = [(f.stem, datasets.load_csv(f))]
        elif suffix in GP_SUFFIXES:
            n_tracks, err = _track_count(f), None
            for t in range(n_tracks):
                try:
                    notes, tags = read_tab(f, t)
                except ValueError as exc:  # not a 6-string guitar track
                    err = err or exc
                    continue
                except Exception as exc:  # a reader bug: say so, don't drop the file silently
                    err = exc
                    print(f"  {f.name} track {t}: {type(exc).__name__}: {exc}", file=sys.stderr)
                    continue
                # read_tab counts frets from the nut; the decoder scores shapes
                # from the capo (as tab_fingerings does), so count them that way.
                capo = next((int(x[5:]) for x in tags if x.startswith("capo:")), 0)
                if capo:
                    notes = [TabNote(n.onset, n.offset, n.midi, n.string, n.fret - capo)
                             for n in notes if n.has_tab and n.fret >= capo]
                parts.append((f"{f.stem}#{t}", notes))
            if not parts:
                print(f"  {f.name}: no usable 6-string guitar track ({n_tracks} tracks; {err})", file=sys.stderr)
        for name, notes in parts:
            p = piece_from_notes(name, group, {datasets.texture(notes)}, notes)
            if p:
                out.append(p)
    return out


def count_strings(pieces: list[Piece]) -> dict[int, list[float]]:
    counts: dict[int, list[float]] = {}
    for p in pieces:
        for fing in p.gold:
            for pos in fing:
                counts.setdefault(pos.midi, [0.0] * 6)[pos.string_index] += 1
    return counts


def _windows(p: Piece, size: int = WINDOW):
    for a in range(0, len(p.frames), size):
        b = min(len(p.frames), a + size)
        sil = list(p.silences[a:b])
        sil[0] = 0.0
        yield p.frames[a:b], p.gold[a:b], sil


def _keyset(f) -> frozenset:
    return frozenset((p.string_index, p.fret) for p in f)


def train(pieces: list[Piece], epochs: int = 8, lr: float = 0.05, seed: int = 0,
          init: FretModel | None = None, fixed: dict[str, float] | None = None,
          l2: float = 0.0, log=print) -> FretModel:
    """
    fixed: weights held at a value (never updated), e.g. {"prior": 0} to learn without the counts.
    l2: each step pulls the weights back toward the starting (hand-tuned) ones by lr * l2 * (w - w0).
    """
    fixed = fixed or {}
    model = FretModel(string_counts=count_strings(pieces))
    if init is not None:
        model.weights = dict(init.weights)
    # The prior starts at weight 1 (use the counts as log-probabilities)
    model.weights["prior"] = max(model.weights.get("prior", 0.0), 1.0)
    model.weights.update(fixed)
    if epochs <= 0:
        return model
    examples = []
    for p in pieces:
        for frames, gold, sil in _windows(p):
            layers = build_lattice(frames, sil, model, extra=gold)
            gold_keys = [_keyset(g) for g in gold]
            allowed = []
            for layer, gk in zip(layers, gold_keys):
                a = np.array([_keyset(f) == gk for f, _ in layer.states], bool)
                allowed.append(a if a.any() else np.ones(len(layer.states), bool))
            examples.append((layers, sil, allowed, gold_keys))
    w = model.vector()
    w0 = w.copy()
    free = np.array([f not in fixed for f in FEATURES], float)
    w_sum, n = np.zeros_like(w), 0
    rng = random.Random(seed)
    for ep in range(epochs):
        rng.shuffle(examples)
        mistakes = 0
        t0 = time.time()
        for layers, sil, allowed, gold_keys in examples:
            pred, _ = viterbi(layers, sil, w)
            wrong = any(i >= 0 and _keyset(layers[k].states[i][0]) != gold_keys[k] for k, i in enumerate(pred))
            if wrong:
                mistakes += 1
                gold, _ = viterbi(layers, sil, w, allowed)
                step = path_features(layers, sil, gold) - path_features(layers, sil, pred)
                w = w - lr * free * (step + l2 * (w - w0))
            w_sum += w
            n += 1
        log(f"  epoch {ep + 1}/{epochs}: {mistakes}/{len(examples)} windows wrong ({time.time() - t0:.0f}s)")
    avg = w_sum / max(n, 1)
    model.weights = {f: float(v) for f, v in zip(FEATURES, avg)}
    return model


def evaluate(pieces: list[Piece], model: FretModel) -> dict:
    """Fraction of tab notes whose string+fret the decoder gets right, overall and per tag."""
    w = model.vector()
    per_tag: dict[str, list[int]] = {}
    total = [0, 0]
    for p in pieces:
        layers = build_lattice(p.frames, p.silences, model)
        path, _ = viterbi(layers, p.silences, w)
        hit = cnt = 0
        for k, i in enumerate(path):
            pred = _keyset(layers[k].states[i][0]) if i >= 0 else frozenset()
            for pos in p.gold[k]:
                cnt += 1
                hit += (pos.string_index, pos.fret) in pred
        for tag in p.tags | {"all"}:
            acc = per_tag.setdefault(tag, [0, 0])
            acc[0] += hit
            acc[1] += cnt
        total[0] += hit
        total[1] += cnt
    return {t: round(h / c, 4) for t, (h, c) in sorted(per_tag.items()) if c}


def _parse_fixed(items) -> dict[str, float]:
    out = {}
    for item in items or []:
        name, _, val = item.partition("=")
        if name not in FEATURES or not val:
            raise SystemExit(f"--fix wants FEATURE=VALUE with FEATURE in {', '.join(FEATURES)}; got {item!r}")
        out[name] = float(val)
    return out


def cmd_train_fretter(args) -> int:
    fixed = _parse_fixed(args.fix)
    pieces = [] if args.no_guitarset else guitarset_pieces()
    for d in args.tabs or []:
        pieces += folder_pieces(Path(d))
    if not pieces:
        raise SystemExit("no training tabs")
    groups = sorted({p.group for p in pieces})
    print(f"{len(pieces)} tabs, {sum(len(p.frames) for p in pieces)} frames, groups {groups}", file=sys.stderr)
    report = {"cv": {}}
    if not args.no_cv:
        rows = []
        for g in groups:
            tr = [p for p in pieces if p.group != g]
            te = [p for p in pieces if p.group == g]
            print(f"fold: hold out {g}", file=sys.stderr)
            prior_only = FretModel(string_counts=count_strings(tr))
            prior_only.weights["prior"] = fixed.get("prior", 1.0)
            m = train(tr, epochs=args.epochs, lr=args.lr, fixed=fixed, l2=args.l2,
                      log=lambda s: print(s, file=sys.stderr))
            res = {"handtuned": evaluate(te, FretModel()), "handtuned+prior": evaluate(te, prior_only),
                   "learned": evaluate(te, m)}
            report["cv"][g] = res
            rows.append(res)
            print(f"  {g}: " + "  ".join(f"{k} {v['all']:.3f}" for k, v in res.items()), file=sys.stderr)
        tags = sorted({t for r in rows for v in r.values() for t in v})
        print("\nHeld-out string+fret accuracy, mean over folds (oracle notes):")
        print("| tag | " + " | ".join(rows[0]) + " |")
        print("|---|" + "---|" * len(rows[0]))
        for t in tags:
            vals = [np.mean([r[k][t] for r in rows if t in r[k]]) for k in rows[0]]
            print(f"| {t} | " + " | ".join(f"{v:.3f}" for v in vals) + " |")
        report["cv_mean"] = {k: float(np.mean([r[k]["all"] for r in rows])) for k in rows[0]}
    if args.out != "none":
        print("training on all groups", file=sys.stderr)
        m = train(pieces, epochs=args.epochs, lr=args.lr, fixed=fixed, l2=args.l2,
                  log=lambda s: print(s, file=sys.stderr))
        gs = [] if args.no_guitarset else [f"guitarset players {','.join(PLAYERS)}"]
        m.meta = {"trained_on": gs + list(args.tabs or []),
                  "epochs": args.epochs, "lr": args.lr, "window": WINDOW, "fixed": fixed, "l2": args.l2,
                  "cv_mean_accuracy": report.get("cv_mean")}
        m.save(args.out)
        print(f"wrote {args.out}", file=sys.stderr)
    if args.report:
        Path(args.report).write_text(json.dumps(report, indent=1))
    return 0


def add_parser(sub) -> None:
    p = sub.add_parser("train-fretter", help="learn the fret decoder from GuitarSet tabs (issue #92)")
    p.add_argument("--out", default="none",
                   help=f"model JSON to write (default: none). The app's model is {DEFAULT_MODEL_PATH}; "
                   "write it only on purpose")
    p.add_argument("--tabs", action="append", help="extra folder of tabs (Guitar Pro, JAMS, CSV with string/fret); "
                   "one cross-validation group per folder; benchmark songs are skipped")
    p.add_argument("--no-guitarset", action="store_true", help="train on --tabs only")
    p.add_argument("--epochs", type=int, default=8)
    p.add_argument("--lr", type=float, default=0.05)
    p.add_argument("--fix", action="append", help="hold a weight, e.g. prior=0 (repeatable); with --epochs 0 "
                   "this scores the hand-tuned weights plus these")
    p.add_argument("--l2", type=float, default=0.0, help="pull toward the hand-tuned weights (0 = off)")
    p.add_argument("--no-cv", action="store_true", help="skip leave-one-player-out cross-validation")
    p.add_argument("--report", help="write the cross-validation numbers as JSON here")
    p.set_defaults(func=cmd_train_fretter)

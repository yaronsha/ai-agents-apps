"""
Learned string/fret decoder (issue #92).

Same search as fretboard.map_sequence_to_frets: Viterbi over states made of a
fingering (one string+fret per note of a chord frame) and a hand position (the
fret under the index finger). The difference is the scoring. Every cost is a
weighted feature, and the weights plus a "where do players put this pitch"
table are learned from real tabs (GuitarSet's hexaphonic annotations, see
benchmark/train_fretter.py) with an averaged structured perceptron.

With no trained model file the weights default to the hand-tuned costs of
fretboard.py, so the behaviour matches map_sequence_to_frets.

Model file (JSON): {"weights": {feature: weight}, "string_counts": {midi: [6 counts]},
"meta": {...}}. Lookup order: the GUITAR_TABBER_FRET_MODEL environment variable
(a path, or "default" for the hand-tuned weights), then guitar_tabber/data/fret_model.json.
"""

from __future__ import annotations

import json
import math
import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path
from typing import Sequence

import numpy as np

from .fretboard import (
    HAND_SPAN,
    MAX_FRET,
    MAX_STRETCH,
    OPEN_SHIFT_SCALE,
    OPEN_STRING_MIDI,
    REST_GAP,
    Fingering,
    FretPosition,
    Tuning,
    _frame_candidates,
)

# Static features: one value per (fingering, hand) state
STATIC = (
    "fretted",  # number of fretted notes
    "height",  # sum of fretted fret numbers / 12
    "stretch",  # a fretted note one fret past the hand span
    "wide",  # chord wider than any hand (emitted anyway)
    "open_up",  # open strings while the hand is above 4th position
    "prior",  # sum over notes of -log P(string | pitch), learned from tabs
    "hand_5_8",  # hand position buckets for fretted fingerings
    "hand_9_12",
    "hand_13",
    "span",  # fret span of the fretted notes in the frame
    "open",  # number of open strings
)
# Transition features: one value per pair of states in consecutive frames
TRANSITION = (
    "shift",  # hand position changed (hand busy before)
    "move",  # frets the hand moved (hand busy before)
    "shift_rest",  # ...after a rest
    "move_rest",
    "shift_open",  # ...after a frame of open strings only
    "move_open",
    "strings",  # change of mean string between frames
    "repeat_moved",  # a pitch repeated from the last frame moved to another string
    "string_jump",  # mean string moved by more than two strings
)
FEATURES = STATIC + TRANSITION
N_STATIC = len(STATIC)

# The hand-tuned costs of fretboard.py written as weights
DEFAULT_WEIGHTS = {
    "fretted": 0.2,
    "height": 0.36,
    "stretch": 1.5,
    "wide": 6.0,
    "open_up": 0.6,
    "prior": 0.0,
    "hand_5_8": 0.0,
    "hand_9_12": 0.0,
    "hand_13": 0.0,
    "span": 0.0,
    "open": 0.0,
    "shift": 2.0,
    "move": 0.5,
    "shift_rest": 0.2,
    "move_rest": 0.05,
    "shift_open": 1.2,
    "move_open": 0.3,
    "strings": 0.03,
    "repeat_moved": 0.0,
    "string_jump": 0.0,
}

PRIOR_ALPHA = 1.0  # add-one smoothing over the strings that can play a pitch
DEFAULT_MODEL_PATH = Path(__file__).resolve().parent / "data" / "fret_model.json"


@dataclass
class FretModel:
    weights: dict[str, float] = field(default_factory=lambda: dict(DEFAULT_WEIGHTS))
    string_counts: dict[int, list[float]] = field(default_factory=dict)
    meta: dict = field(default_factory=dict)

    def vector(self) -> np.ndarray:
        return np.array([self.weights.get(f, DEFAULT_WEIGHTS[f]) for f in FEATURES], float)

    def neglogp(self, string: int, fret: int) -> float:
        """
        -log P(string | pitch) from the tab counts; 0 when there are none.
        Counts are kept in standard tuning, so in another tuning a position is
        scored as the same shape (string, fret) would be in standard.
        """
        midi = OPEN_STRING_MIDI[string] + fret
        counts = self.string_counts.get(midi)
        if not counts:
            return 0.0
        valid = [s for s, o in enumerate(OPEN_STRING_MIDI) if 0 <= midi - o <= MAX_FRET]
        if string not in valid:  # past the last fret: no counts can speak for it
            return 0.0
        total = sum(counts[s] for s in valid) + PRIOR_ALPHA * len(valid)
        return -math.log((counts[string] + PRIOR_ALPHA) / total)

    def to_json(self) -> dict:
        return {
            "weights": {f: round(float(self.weights[f]), 5) for f in FEATURES},
            "string_counts": {str(m): c for m, c in sorted(self.string_counts.items())},
            "meta": self.meta,
        }

    @classmethod
    def from_json(cls, data: dict) -> "FretModel":
        w = dict(DEFAULT_WEIGHTS)
        w.update({k: float(v) for k, v in data.get("weights", {}).items() if k in DEFAULT_WEIGHTS})
        counts = {int(m): [float(x) for x in c] for m, c in data.get("string_counts", {}).items()}
        return cls(w, counts, dict(data.get("meta", {})))

    def save(self, path: str | Path) -> None:
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        Path(path).write_text(json.dumps(self.to_json(), indent=1) + "\n")


def load_model(path: str | Path | None = None) -> FretModel:
    if path is None:
        path = os.environ.get("GUITAR_TABBER_FRET_MODEL") or DEFAULT_MODEL_PATH
    if str(path) == "default":
        return FretModel()
    return _load_cached(str(Path(path).expanduser().resolve()))


@lru_cache(maxsize=8)
def _load_cached(path: str) -> FretModel:
    p = Path(path)
    if not p.exists():
        return FretModel()
    return FretModel.from_json(json.loads(p.read_text()))


# --------------------------------------------------------------------- lattice

@dataclass
class Layer:
    """Candidate states of one frame and their features."""

    states: list[tuple[Fingering, int]]
    static: np.ndarray  # (n, N_STATIC)
    hands: np.ndarray  # (n,)
    mean_string: np.ndarray  # (n,)
    all_open: np.ndarray  # (n,) bool
    string_of: dict[int, np.ndarray]  # midi -> string per state (-1: not in fingering)

    def __len__(self) -> int:
        return len(self.states)


def _static_features(fingering: Fingering, h: int, model: FretModel, wide: bool) -> list[float]:
    fretted = [p.fret for p in fingering if p.fret > 0]
    n_open = len(fingering) - len(fretted)
    f = [0.0] * N_STATIC
    f[0] = len(fretted)
    f[1] = sum(fretted) / 12.0
    if fretted and not wide and max(fretted) > h + HAND_SPAN:
        f[2] = 1.0
    f[3] = 1.0 if wide else 0.0
    if n_open and h > HAND_SPAN + 1 and not wide:  # as fretboard._hand_options' wide branch
        f[4] = n_open
    f[5] = sum(model.neglogp(p.string_index, p.fret) for p in fingering)
    if fretted:
        f[6] = 1.0 if 5 <= h <= 8 else 0.0
        f[7] = 1.0 if 9 <= h <= 12 else 0.0
        f[8] = 1.0 if h >= 13 else 0.0
        f[9] = (max(fretted) - min(fretted)) / 4.0
    f[10] = n_open
    return f


def _hands(fingering: Fingering, max_fret: int, free_hands) -> tuple[list[int], bool]:
    """Hand positions that can play this fingering, and whether it is too wide for any."""
    fretted = [p.fret for p in fingering if p.fret > 0]
    if not fretted:
        return list(free_hands), False
    top = max(1, max_fret - HAND_SPAN)
    lo, hi = min(fretted), max(fretted)
    hands = list(range(max(1, hi - HAND_SPAN - MAX_STRETCH), min(lo, top) + 1))
    if not hands:
        return [lo], True
    return hands, False


def _key(fingering: Fingering) -> frozenset:
    return frozenset((p.string_index, p.fret) for p in fingering)


def is_rest(silences: Sequence[float] | None, k: int) -> bool:
    return silences is not None and k > 0 and silences[k] >= REST_GAP


def build_lattice(
    frames: Sequence[Sequence[int]],
    silences: Sequence[float] | None,
    model: FretModel,
    max_fret: int = MAX_FRET,
    extra: Sequence[Fingering | None] | None = None,
    tuning: Tuning = OPEN_STRING_MIDI,
) -> list[Layer]:
    """One Layer per frame. extra: a fingering per frame to add if missing (training)."""
    layers: list[Layer] = []
    any_hand = range(1, max(1, max_fret - HAND_SPAN) + 1)
    for k, midis in enumerate(frames):
        prev_hands = sorted({h for _, h in layers[-1].states}) if layers else []
        free = any_hand if not prev_hands or is_rest(silences, k) else prev_hands
        cands = list(_frame_candidates(midis, max_fret, tuning))
        if extra is not None and extra[k]:
            keys = {_key(c) for c in cands}
            if _key(extra[k]) not in keys:
                cands.append(tuple(extra[k]))
        states, feats = [], []
        for fing in cands:
            hands, wide = _hands(fing, max_fret, free)
            for h in hands:
                states.append((fing, h))
                feats.append(_static_features(fing, h, model, wide))
        midi_set = sorted({p.midi for fing, _ in states for p in fing})
        string_of = {
            m: np.array([next((p.string_index for p in f if p.midi == m), -1) for f, _ in states])
            for m in midi_set
        }
        layers.append(Layer(
            states=states,
            static=np.array(feats, float).reshape(len(states), N_STATIC),
            hands=np.array([h for _, h in states]),
            mean_string=np.array([sum(p.string_index for p in f) / len(f) for f, _ in states]),
            all_open=np.array([all(p.fret == 0 for p in f) for f, _ in states], bool),
            string_of=string_of,
        ))
    return layers


def transition_features(prev: Layer, cur: Layer, rest: bool) -> np.ndarray:
    """(len(TRANSITION), n_prev, n_cur) feature tensor."""
    np_, nc = len(prev), len(cur)
    out = np.zeros((len(TRANSITION), np_, nc))
    shifted = (prev.hands[:, None] != cur.hands[None, :]).astype(float)
    moved = np.abs(prev.hands[:, None] - cur.hands[None, :]).astype(float)
    op = prev.all_open[:, None].astype(float)
    if rest:  # after open strings too, the hand-tuned scales multiply (fretboard.OPEN_SHIFT_SCALE)
        scale = 1.0 - (1.0 - OPEN_SHIFT_SCALE) * op
        out[2], out[3] = shifted * scale, moved * scale
    else:
        out[0], out[1] = shifted * (1 - op), moved * (1 - op)
        out[4], out[5] = shifted * op, moved * op
    ds = np.abs(prev.mean_string[:, None] - cur.mean_string[None, :])
    out[6] = ds
    out[8] = (ds > 2.0).astype(float)
    for m, cur_s in cur.string_of.items():
        prev_s = prev.string_of.get(m)
        if prev_s is None:
            continue
        both = (prev_s[:, None] >= 0) & (cur_s[None, :] >= 0)
        out[7] += (both & (prev_s[:, None] != cur_s[None, :])).astype(float)
    return out


# --------------------------------------------------------------------- decoding

def _segments(layers: list[Layer]):
    """(start, end) runs of frames that have candidates."""
    k = 0
    while k < len(layers):
        if not len(layers[k]):
            k += 1
            continue
        end = k
        while end < len(layers) and len(layers[end]):
            end += 1
        yield k, end
        k = end


def viterbi(
    layers: list[Layer],
    silences: Sequence[float] | None,
    w: np.ndarray,
    allowed: list[np.ndarray] | None = None,
) -> tuple[list[int], float]:
    """(index of the chosen state per frame, -1 where there are no candidates; summed path cost)."""
    ws, wt = w[:N_STATIC], w[N_STATIC:]
    path = [-1] * len(layers)
    total_cost = 0.0
    for start, end in _segments(layers):
        def static(k):
            c = layers[k].static @ ws
            if allowed is not None:
                c = np.where(allowed[k], c, np.inf)
            return c

        cost = static(start)
        back = []
        for k in range(start + 1, end):
            t = np.tensordot(wt, transition_features(layers[k - 1], layers[k], is_rest(silences, k)), 1)
            total = cost[:, None] + t
            ptr = np.argmin(total, axis=0)
            cost = total[ptr, np.arange(len(layers[k]))] + static(k)
            back.append(ptr)
        idx = int(np.argmin(cost))
        total_cost += float(cost[idx])
        for k in range(end - 1, start - 1, -1):
            path[k] = idx
            if k > start:
                idx = int(back[k - start - 1][idx])
    return path, total_cost


def path_features(layers: list[Layer], silences, path: list[int]) -> np.ndarray:
    phi = np.zeros(len(FEATURES))
    for k, i in enumerate(path):
        if i < 0:
            continue
        phi[:N_STATIC] += layers[k].static[i]
        if k > 0 and path[k - 1] >= 0:
            t = transition_features(layers[k - 1], layers[k], is_rest(silences, k))
            phi[N_STATIC:] += t[:, path[k - 1], i]
    return phi


def decode_with_cost(
    frames: Sequence[Sequence[int]],
    silences: Sequence[float] | None = None,
    model: FretModel | None = None,
    max_fret: int = MAX_FRET,
    tuning: Tuning = OPEN_STRING_MIDI,
) -> tuple[list[Fingering], float]:
    """Like fretboard.map_sequence_with_cost, scored by the model: (fingerings, path cost)."""
    if silences is not None and len(silences) != len(frames):
        raise ValueError(f"got {len(silences)} silences for {len(frames)} frames")
    model = model or load_model()
    layers = build_lattice(frames, silences, model, max_fret, tuning=tuning)
    path, cost = viterbi(layers, silences, model.vector())
    return [layers[k].states[i][0] if i >= 0 else () for k, i in enumerate(path)], cost


def decode_fingerings(frames, silences=None, model=None, max_fret=MAX_FRET, tuning=OPEN_STRING_MIDI):
    """Drop-in for fretboard.map_sequence_to_frets, scored by the model."""
    return decode_with_cost(frames, silences, model, max_fret, tuning)[0]


__all__ = [
    "FEATURES", "DEFAULT_WEIGHTS", "FretModel", "FretPosition", "load_model",
    "build_lattice", "viterbi", "path_features", "decode_fingerings", "decode_with_cost",
    "transition_features",
]

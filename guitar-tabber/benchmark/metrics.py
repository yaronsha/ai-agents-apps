"""Scoring for the guitar-tabber benchmark. Definitions: benchmark/METRICS.md.

Pure functions over two note lists, so every engine (built in, plug-in or a
predictions file from another environment) is scored by exactly the same code.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import maximum_bipartite_matching

ONSET_TOL = 0.05  # seconds (mir_eval default)
PITCH_TOL = 0.5  # semitones = 50 cents, inclusive (mir_eval default)
OFFSET_RATIO = 0.2  # offset tolerance = max(OFFSET_MIN_TOL, 0.2 * ref duration)
OFFSET_MIN_TOL = 0.05
FRAME_HOP = 0.01  # seconds per frame for frame-level metrics
CHORD_WINDOW = 0.05  # notes starting within this of each other are played together
MAX_SPAN = 5  # widest fret stretch (fretted notes only) counted as playable
OPEN_STRING_MIDI = (40, 45, 50, 55, 59, 64)


@dataclass(frozen=True)
class TabNote:
    """One note. ``string`` 0 = low E ... 5 = high e; None when not known."""

    onset: float
    offset: float
    midi: float
    string: int | None = None
    fret: int | None = None

    @property
    def has_tab(self) -> bool:
        return self.string is not None and self.fret is not None


def _match(ref: list[TabNote], est: list[TabNote], same) -> int:
    """Size of a maximum one-to-one matching of notes with |onset diff| <= ONSET_TOL and same(r, e)."""
    if not ref or not est:
        return 0
    r_on = np.array([n.onset for n in ref])
    e_on = np.array([n.onset for n in est])
    order = np.argsort(e_on)
    rows, cols = [], []
    for i, r in enumerate(ref):
        lo = np.searchsorted(e_on[order], r.onset - ONSET_TOL - 1e-4, "left")
        hi = np.searchsorted(e_on[order], r.onset + ONSET_TOL + 1e-4, "right")
        for j in order[lo:hi]:
            if _close(e_on[j] - r_on[i], ONSET_TOL) and same(r, est[j]):
                rows.append(i)
                cols.append(j)
    if not rows:
        return 0
    graph = csr_matrix((np.ones(len(rows)), (rows, cols)), shape=(len(ref), len(est)))
    return int((maximum_bipartite_matching(graph, perm_type="column") >= 0).sum())


def _close(diff: float, tol: float) -> bool:
    """mir_eval rounds time differences to 4 decimals before comparing."""
    return round(abs(diff), 4) <= tol


def _pitch_ok(r: TabNote, e: TabNote) -> bool:
    return abs(r.midi - e.midi) <= PITCH_TOL + 1e-9


def _offset_ok(r: TabNote, e: TabNote) -> bool:
    tol = max(OFFSET_MIN_TOL, OFFSET_RATIO * (r.offset - r.onset))
    return _pitch_ok(r, e) and _close(r.offset - e.offset, tol)


def _chroma_ok(r: TabNote, e: TabNote) -> bool:
    d = abs(r.midi - e.midi) % 12
    return min(d, 12 - d) <= PITCH_TOL + 1e-9


def _tab_ok(r: TabNote, e: TabNote) -> bool:
    return r.string == e.string and r.fret == e.fret


def prf(hits: int, n_ref: int, n_est: int) -> tuple[float, float, float]:
    p = hits / n_est if n_est else 0.0
    r = hits / n_ref if n_ref else 0.0
    f = 2 * p * r / (p + r) if p + r else 0.0
    return p, r, f


def _frames(notes: list[TabNote], n_frames: int, key) -> list[set]:
    """Active labels per FRAME_HOP frame; a note covers [onset, offset)."""
    out: list[set] = [set() for _ in range(n_frames)]
    for n in notes:
        a = int(round(n.onset / FRAME_HOP))
        b = max(a + 1, int(round(n.offset / FRAME_HOP)))
        label = key(n)
        for k in range(max(a, 0), min(b, n_frames)):
            out[k].add(label)
    return out


def _frame_counts(ref, est, key) -> tuple[int, int, int]:
    end = max([n.offset for n in ref + est] or [0.0])
    n_frames = int(np.ceil(end / FRAME_HOP)) + 1
    rf, ef = _frames(ref, n_frames, key), _frames(est, n_frames, key)
    hits = sum(len(a & b) for a, b in zip(rf, ef))
    return hits, sum(map(len, rf)), sum(map(len, ef))


@dataclass
class TrackScore:
    """Raw counts for one track; F1s are derived so results can be pooled."""

    n_ref: int
    n_est: int
    onset_hits: int
    note_hits: int
    note_offset_hits: int
    chroma_hits: int
    # Tab counts use only notes that carry string/fret on both sides
    n_ref_tab: int
    n_est_tab: int
    tab_hits: int
    tab_note_hits: int  # pitch hits among those notes (denominator of TDR)
    frame_pitch: tuple[int, int, int]  # hits, ref, est
    frame_tab: tuple[int, int, int]
    # Playability of the estimated tab: (playable clusters, clusters with tab)
    playable: tuple[int, int] = (0, 0)

    def to_dict(self) -> dict:
        return asdict(self)


def playability(est: list[TabNote], tuning=OPEN_STRING_MIDI) -> tuple[int, int]:
    """
    (playable, total) over groups of estimated tab notes that start within
    CHORD_WINDOW. A group is playable when every (string, fret) really gives
    the note's pitch, no string is used twice, and the fretted notes span at
    most MAX_SPAN frets. ``tuning`` = open strings (frets count from the nut).
    """
    notes = sorted((n for n in est if n.has_tab), key=lambda n: n.onset)
    groups: list[list[TabNote]] = []
    for n in notes:
        if groups and n.onset - groups[-1][0].onset <= CHORD_WINDOW:
            groups[-1].append(n)
        else:
            groups.append([n])
    ok = 0
    for g in groups:
        strings = [n.string for n in g]
        frets = [n.fret for n in g if n.fret > 0]
        valid = all(
            0 <= n.string < 6 and 0 <= n.fret <= 24
            and abs(tuning[n.string] + n.fret - n.midi) < PITCH_TOL + 1e-9
            for n in g
        )
        if valid and len(set(strings)) == len(strings) and (not frets or max(frets) - min(frets) <= MAX_SPAN):
            ok += 1
    return ok, len(groups)


def score_track(ref: list[TabNote], est: list[TabNote], tuning=OPEN_STRING_MIDI) -> TrackScore:
    ref_tab = [n for n in ref if n.has_tab]
    # An estimated note without string/fret is a tab miss, so it stays in the count
    est_tab = [n for n in est if n.has_tab] if ref_tab else []
    tab_frames = (0, 0, 0)
    if ref_tab:
        # Untabbed estimated notes stay in, as a label that never matches (as in tab_f1)
        tab_frames = _frame_counts(ref_tab, est, key=lambda n: (n.string, n.fret) if n.has_tab else "untabbed")
    return TrackScore(
        n_ref=len(ref),
        n_est=len(est),
        onset_hits=_match(ref, est, lambda r, e: True),
        note_hits=_match(ref, est, _pitch_ok),
        note_offset_hits=_match(ref, est, _offset_ok),
        chroma_hits=_match(ref, est, _chroma_ok),
        n_ref_tab=len(ref_tab),
        n_est_tab=len(est) if ref_tab else 0,
        tab_hits=_match(ref_tab, est_tab, _tab_ok),
        tab_note_hits=_match(ref_tab, est_tab, _pitch_ok),
        frame_pitch=_frame_counts(ref, est, key=lambda n: int(round(n.midi))),
        frame_tab=tab_frames,
        playable=playability(est, tuning),
    )


# name -> (hits, n_ref, n_est) extractor; order is the table's column order
METRICS = {
    "onset_f1": lambda s: (s.onset_hits, s.n_ref, s.n_est),
    "note_f1": lambda s: (s.note_hits, s.n_ref, s.n_est),
    "note_off_f1": lambda s: (s.note_offset_hits, s.n_ref, s.n_est),
    "chroma_f1": lambda s: (s.chroma_hits, s.n_ref, s.n_est),
    "tab_f1": lambda s: (s.tab_hits, s.n_ref_tab, s.n_est_tab) if s.n_ref_tab else None,
    "frame_f1": lambda s: s.frame_pitch,
    "frame_tab_f1": lambda s: s.frame_tab if s.n_ref_tab else None,
}


def track_metrics(s: TrackScore) -> dict[str, float | None]:
    out: dict[str, float | None] = {}
    for name, get in METRICS.items():
        c = get(s)
        out[name] = None if c is None else prf(*c)[2]
    p, r, _ = prf(s.note_hits, s.n_ref, s.n_est)
    out["note_p"] = p if s.n_est else None
    out["note_r"] = r
    out["tdr"] = s.tab_hits / s.tab_note_hits if s.tab_note_hits else None
    ok, total = s.playable
    out["playable"] = ok / total if total else None
    return out


EXTRA = ("note_p", "note_r", "tdr", "playable")
ALL_METRICS = tuple(METRICS) + EXTRA


def aggregate(scores: list[TrackScore]) -> dict[str, float | None]:
    """Macro average over tracks (each track counts once). Missing values are skipped."""
    per = [track_metrics(s) for s in scores]
    out: dict[str, float | None] = {}
    for key in ALL_METRICS:
        vals = [m[key] for m in per if m[key] is not None]
        out[key] = float(np.mean(vals)) if vals else None
    return out

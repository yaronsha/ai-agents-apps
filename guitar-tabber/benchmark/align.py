"""Turn a published tab into a timed answer key for a real recording.

1. Read the tab (Guitar Pro 3/4/5 via pyguitarpro, or a CSV with nominal times)
   into notes on the tab's own clock (its tempo, repeats unrolled).
2. Align that clock to the recording with dynamic time warping on chroma
   (what pitch classes sound when), the standard score-to-audio method.
3. Snap each note to the nearest detected attack within ``SNAP`` seconds.

The result is an approximate key: report the alignment check (`onset_within_50ms`
on self-tests, `cost` per song) next to scores from it. See METRICS.md.
"""

from __future__ import annotations

from pathlib import Path

import numpy as np

from .metrics import TabNote

SR = 22050
HOP = 512  # ~23 ms frames
SNAP = 0.07  # seconds
STANDARD = (40, 45, 50, 55, 59, 64)


# ---------------------------------------------------------------- reading tabs

def _playback_order(headers) -> list[int]:
    """Measure indices in playing order: simple repeats and alternative endings unrolled."""
    order: list[int] = []
    i, start, passes, jumps = 0, 0, 1, {}
    guard = 0
    while i < len(headers) and guard < 10000:
        guard += 1
        h = headers[i]
        if h.isRepeatOpen and (not order or order[-1] != i):
            if start != i:
                start, passes = i, 1
        alt = getattr(h, "repeatAlternative", 0) or 0
        if alt and not (alt >> (passes - 1)) & 1:
            i += 1
            continue
        order.append(i)
        close = getattr(h, "repeatClose", -1) or -1
        if close > 0:
            done = jumps.get(i, 0)
            if done < close:
                jumps[i] = done + 1
                passes += 1
                i = start
                continue
            jumps[i] = 0
        i += 1
    return order


def read_guitar_pro(path: Path, track: int = 0, measures: tuple[int, int] | None = None
                    ) -> tuple[list[TabNote], set[str]]:
    """Notes of one track on the tab's clock. ``measures`` = (first, last) printed bar numbers to keep."""
    import guitarpro

    song = guitarpro.parse(str(path))
    tr = song.tracks[track]
    if tr.isPercussionTrack or len(tr.strings) != 6:
        raise ValueError(f"track {track} ({tr.name!r}) is not a 6-string guitar")
    tuning = [s.value for s in sorted(tr.strings, key=lambda s: s.number, reverse=True)]  # low -> high
    capo = int(tr.offset or 0)
    tags = set()
    if tuple(tuning) != STANDARD:
        tags.add("nonstandard-tuning")
    if capo:
        tags.add("capo")

    headers = song.measureHeaders
    tempo = float(song.tempo)
    clock = 0.0  # seconds at the start of the current measure
    notes: list[TabNote] = []
    ringing: dict[int, int] = {}  # string -> index in notes, for ties
    for mi in _playback_order(headers):
        h, measure = headers[mi], tr.measures[mi]
        if measures and not measures[0] <= h.number <= measures[1]:
            continue
        beats = sorted((b for v in measure.voices for b in v.beats), key=lambda b: b.start)
        cursor_tick, cursor_sec = h.start, clock
        for b in beats:
            cursor_sec += (b.start - cursor_tick) / 960.0 * 60.0 / tempo
            cursor_tick = b.start
            mix = b.effect.mixTableChange if b.effect else None
            if mix is not None and mix.tempo is not None and mix.tempo.value:
                tempo = float(mix.tempo.value)
            dur = b.duration.time / 960.0 * 60.0 / tempo
            for n in b.notes:
                s = 6 - n.string  # GP string 1 = high e
                if n.type.name == "tie" and s in ringing:
                    k = ringing[s]
                    prev = notes[k]
                    notes[k] = TabNote(prev.onset, cursor_sec + dur, prev.midi, prev.string, prev.fret)
                    continue
                if n.type.name != "normal":
                    continue
                fret = n.value + capo
                notes.append(TabNote(cursor_sec, cursor_sec + dur, float(tuning[s] + fret), s, fret))
                ringing[s] = len(notes) - 1
        clock += h.length / 960.0 * 60.0 / tempo
    return sorted(notes, key=lambda n: (n.onset, n.string)), tags


def read_tab(path: Path, track: int = 0, measures: tuple[int, int] | None = None
             ) -> tuple[list[TabNote], set[str]]:
    path = Path(path)
    if path.suffix.lower() in (".gp3", ".gp4", ".gp5", ".gtp"):
        return read_guitar_pro(path, track, measures)
    if path.suffix.lower() == ".csv":
        from .datasets import load_csv

        return load_csv(path), set()
    raise ValueError(f"unsupported tab format {path.suffix} (use .gp3/.gp4/.gp5 or .csv)")


# ---------------------------------------------------------------- alignment

def _note_chroma(notes: list[TabNote], n_frames: int) -> np.ndarray:
    """
    Features the tab predicts: 12 chroma rows where each note decays from its
    onset like a plucked string, plus 12 rows of attack impulses, so repeated
    chords and re-plucks still pin the timing.
    """
    c = np.zeros((24, n_frames))
    fps = SR / HOP
    for n in notes:
        a = int(n.onset * fps)
        b = min(n_frames, max(a + 1, int(n.offset * fps) + int(0.3 * fps)))
        if a >= n_frames:
            continue
        env = np.exp(-np.arange(b - a) / (0.6 * fps))
        pc = int(round(n.midi)) % 12
        c[pc, a:b] += env
        c[12 + pc, a:min(n_frames, a + 2)] += 1.0
    return _norm(c)


def _norm(feat: np.ndarray) -> np.ndarray:
    """Normalise the chroma and attack halves separately per frame."""
    out = feat.copy() + 1e-3
    for rows in (slice(0, 12), slice(12, 24)):
        part = out[rows]
        out[rows] = part / np.linalg.norm(part, axis=0, keepdims=True)
    return out


def _audio_features(y: np.ndarray) -> np.ndarray:
    import librosa

    chroma = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=HOP)
    rise = np.maximum(0.0, np.diff(chroma, axis=1, prepend=chroma[:, :1]))
    onset = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP)
    onset = onset[: chroma.shape[1]] / (onset.max() + 1e-9)
    attacks = rise * onset[None, :]  # pitch classes that grow at an attack
    return _norm(np.vstack([chroma, attacks]))


def align(notes: list[TabNote], audio: Path, subseq: bool = False) -> tuple[list[TabNote], dict]:
    """Retime ``notes`` (tab clock) onto ``audio``. Returns (notes, info)."""
    import librosa

    y, _ = librosa.load(str(audio), sr=SR, mono=True)
    # The recording should be clipped to the tabbed passage (start/end in the
    # song list); leading and trailing silence is trimmed here.
    _, (lead, tail) = librosa.effects.trim(y, top_db=40)
    lead_t = lead / SR
    y = y[lead:tail]
    audio_feat = _audio_features(y)
    first = min(n.onset for n in notes)
    notes = [TabNote(n.onset - first, n.offset - first, n.midi, n.string, n.fret) for n in notes]
    end = max(n.offset for n in notes)
    tab_feat = _note_chroma(notes, int(end * SR / HOP) + 2)
    D, wp = librosa.sequence.dtw(X=tab_feat, Y=audio_feat, metric="cosine", subseq=subseq)
    wp = wp[::-1]
    cost = float(D[wp[-1, 0], wp[-1, 1]] / len(wp))
    tab_t = wp[:, 0] * HOP / SR
    aud_t = wp[:, 1] * HOP / SR + lead_t
    # one audio time per tab frame (median over the path), then a monotonic map
    uniq, inv = np.unique(tab_t, return_inverse=True)
    mapped = np.array([np.median(aud_t[inv == k]) for k in range(len(uniq))])
    mapped = np.maximum.accumulate(mapped)
    warp = lambda t: float(np.interp(t, uniq, mapped))  # noqa: E731

    onset_env = librosa.onset.onset_strength(y=y, sr=SR, hop_length=HOP)
    attacks = librosa.onset.onset_detect(onset_envelope=onset_env, sr=SR, hop_length=HOP,
                                         units="time", backtrack=True) + lead_t
    out = []
    snapped = 0
    for n in notes:
        on, off = warp(n.onset), warp(n.offset)
        if len(attacks):
            k = int(np.argmin(np.abs(attacks - on)))
            if abs(attacks[k] - on) <= SNAP:
                on = float(attacks[k])
                snapped += 1
        out.append(TabNote(on, max(off, on + 0.05), n.midi, n.string, n.fret))
    info = {"cost": round(cost, 4), "snapped": round(snapped / max(1, len(notes)), 3),
            "audio_span": [round(float(aud_t[0]), 2), round(float(aud_t[-1]), 2)]}
    return sorted(out, key=lambda n: (n.onset, n.midi)), info


def write_csv(notes: list[TabNote], path: Path) -> None:
    lines = ["onset,offset,midi,string,fret"]
    for n in notes:
        s = "" if n.string is None else n.string
        f = "" if n.fret is None else n.fret
        lines.append(f"{n.onset:.4f},{n.offset:.4f},{n.midi:g},{s},{f}")
    Path(path).write_text("\n".join(lines) + "\n")

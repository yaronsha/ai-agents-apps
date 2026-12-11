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

def tuning_tags(tuning, capo: int) -> set[str]:
    """Tags that carry a tab's tuning and capo to the Track (see datasets.Track)."""
    from guitar_tabber.tuning import tuning_name

    tags = {f"tuning:{tuning_name(tuning) or ','.join(str(m) for m in tuning)}"}
    if tuple(tuning) != STANDARD:
        tags.add("nonstandard-tuning")
    if capo:
        tags |= {"capo", f"capo:{capo}"}
    return tags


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
    tags = tuning_tags(tuning, capo)

    headers = song.measureHeaders
    # Tempo changes can sit on any track (usually track 1) and in bars that
    # ``measures`` drops, so collect them from every track up front, by tick.
    changes = {0: float(song.tempo)}
    for other in song.tracks:
        for m in other.measures:
            for v in m.voices:
                for b in v.beats:
                    mix = b.effect.mixTableChange if b.effect else None
                    if mix is not None and mix.tempo is not None and mix.tempo.value:
                        changes[b.start] = float(mix.tempo.value)
    ticks = sorted(changes)

    def secs(t0: int, t1: int) -> float:
        """Seconds between two ticks under the tempo map (960 ticks per quarter)."""
        total, t = 0.0, t0
        while t < t1:
            k = max(0, np.searchsorted(ticks, t, "right") - 1)
            nxt = ticks[k + 1] if k + 1 < len(ticks) else t1
            seg_end = min(t1, nxt if nxt > t else t1)
            total += (seg_end - t) / 960.0 * 60.0 / changes[ticks[k]]
            t = seg_end
        return total

    clock = 0.0  # seconds at the start of the current (kept) measure
    notes: list[TabNote] = []
    ringing: dict[int, int] = {}  # string -> index in notes, for ties
    for mi in _playback_order(headers):
        h, measure = headers[mi], tr.measures[mi]
        if measures and not measures[0] <= h.number <= measures[1]:
            continue
        beats = sorted((b for v in measure.voices for b in v.beats), key=lambda b: b.start)
        for b in beats:
            cursor_sec = clock + secs(h.start, b.start)
            dur = secs(b.start, b.start + b.duration.time)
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
        clock += secs(h.start, h.start + h.length)
    return sorted(notes, key=lambda n: (n.onset, n.string)), tags


def merge_tracks(parts: list[list[TabNote]], window: float = 0.03) -> list[TabNote]:
    """Notes of several guitar tracks as one key; a pitch two guitars double counts once."""
    out: list[TabNote] = []
    last: dict[int, float] = {}  # midi -> onset of the last kept note
    for n in sorted((n for p in parts for n in p), key=lambda n: (n.onset, n.string if n.string is not None else 9)):
        k = int(round(n.midi))
        if k in last and n.onset - last[k] < window:
            continue
        last[k] = n.onset
        out.append(n)
    return out


def read_tab(path: Path, track: int | list[int] = 0, measures: tuple[int, int] | None = None
             ) -> tuple[list[TabNote], set[str]]:
    """Notes of one guitar track, or of several merged (``track`` = list), on the tab's clock."""
    path = Path(path)
    suffix = path.suffix.lower()
    if suffix in (".gp3", ".gp4", ".gp5", ".gtp"):
        reader = read_guitar_pro
    elif suffix in (".gp", ".gpx"):
        reader = read_gpif
    elif suffix == ".csv":
        from .datasets import load_csv

        return load_csv(path), set()
    else:
        raise ValueError(f"unsupported tab format {path.suffix} (use .gp3/.gp4/.gp5/.gpx/.gp or .csv)")
    if isinstance(track, int):
        return reader(path, track, measures)
    parts, tags, setups = [], set(), set()
    for t in track:
        notes, t_tags = reader(path, t, measures)
        parts.append(notes)
        tags |= t_tags
        setups.add(frozenset(x for x in t_tags if x.startswith(("tuning:", "capo:"))))
    if len(setups) > 1:
        # One Track carries one tuning and capo; strings/frets from different ones can't be scored together
        found = "; ".join(sorted(", ".join(sorted(s)) or "tuning:standard" for s in setups))
        raise ValueError(f"tracks {track} of {path.name} differ in tuning or capo ({found}): merge only matching tracks")
    return merge_tracks(parts), tags | {"multi-track"}


# ---------------------------------------------------------------- Guitar Pro 6 / 7 (GPIF)

def _bcfz_decompress(data: bytes) -> bytes:
    """Guitar Pro 6 .gpx container: 'BCFZ' + LE length + an LZ77-style bit stream."""
    import struct

    expected = struct.unpack_from("<i", data, 4)[0]
    pos, bit = 8, 0
    out = bytearray()

    def bits(n: int, reverse: bool = False) -> int:
        nonlocal pos, bit
        v = 0
        for i in range(n):
            b = (data[pos] >> (7 - bit)) & 1
            bit += 1
            if bit == 8:
                bit, pos = 0, pos + 1
            v = v | (b << i) if reverse else (v << 1) | b
        return v

    while len(out) < expected and pos < len(data):
        if bits(1):  # back-reference
            word = bits(4)
            offset, size = bits(word, True), bits(word, True)
            start = len(out) - offset
            out += out[start:start + min(offset, size)]
        else:  # literal bytes
            for _ in range(bits(2, True)):
                out.append(bits(8))
    return bytes(out[:expected])


def _bcfs_files(data: bytes) -> dict[str, bytes]:
    """Files inside an uncompressed 'BCFS' block (4 KiB sectors)."""
    import struct

    data, sector_size = data[4:], 0x1000
    files: dict[str, bytes] = {}
    offset = sector_size
    while offset + 3 < len(data):
        if struct.unpack_from("<i", data, offset)[0] == 2:  # file entry
            name = data[offset + 4:offset + 4 + 127].split(b"\0")[0].decode("utf-8", "replace")
            size = struct.unpack_from("<i", data, offset + 0x8C)[0]
            ptr, buf, k = offset + 0x94, bytearray(), 0
            while (sector := struct.unpack_from("<i", data, ptr + 4 * k)[0]) != 0:
                k += 1
                offset = sector * sector_size  # as Guitar Pro itself: scanning resumes after the data
                buf += data[offset:offset + sector_size]
            files[name] = bytes(buf[:size])
        offset += sector_size
    return files


def gpif_xml(path: Path) -> bytes:
    """score.gpif of a Guitar Pro 7/8 .gp (zip) or Guitar Pro 6 .gpx (BCFZ/BCFS) file."""
    import zipfile

    raw = Path(path).read_bytes()
    if raw[:2] == b"PK":
        with zipfile.ZipFile(path) as z:
            return z.read("Content/score.gpif")
    if raw[:4] == b"BCFZ":
        raw = _bcfz_decompress(raw)
    if raw[:4] == b"BCFS":
        return _bcfs_files(raw)["score.gpif"]
    raise ValueError(f"{path}: not a Guitar Pro 6/7 file")


NOTE_VALUES = {"Whole": 4.0, "Half": 2.0, "Quarter": 1.0, "Eighth": 0.5, "16th": 0.25,
               "32nd": 0.125, "64th": 0.0625, "128th": 0.03125}
TEMPO_UNIT = {1: 0.5, 2: 1.0, 3: 1.5, 4: 2.0, 5: 3.0}  # automation reference note, in quarters


def read_gpif(path: Path, track: int = 0, measures: tuple[int, int] | None = None
              ) -> tuple[list[TabNote], set[str]]:
    """Notes of one track of a Guitar Pro 6/7 file, on the tab's clock (as ``read_guitar_pro``)."""
    import xml.etree.ElementTree as ET

    root = ET.fromstring(gpif_xml(path))
    by_id = {name: {e.get("id"): e for e in root.find(name) if e.get("id") is not None}
             for name in ("Bars", "Voices", "Beats", "Notes", "Rhythms") if root.find(name) is not None}
    tracks = list(root.find("Tracks"))
    tr = tracks[track]
    # A master bar lists one bar per staff, not per track (a piano track has two staves).
    bar_slot = sum(max(1, len(t.findall(".//Staff"))) for t in tracks[:track])
    name = tr.findtext("Name", "").strip()
    pitches = tr.find(".//Property[@name='Tuning']/Pitches")
    tuning = [int(x) for x in pitches.text.split()] if pitches is not None else []
    if len(tuning) != 6 or not any(tuning):
        raise ValueError(f"track {track} ({name!r}) is not a 6-string guitar")
    capo = int(tr.findtext(".//Property[@name='CapoFret']/Fret") or 0)
    tags = tuning_tags(tuning, capo)

    tempos: dict[int, float] = {}  # master bar -> quarter notes per minute
    for a in root.findall("MasterTrack/Automations/Automation"):
        if a.findtext("Type") == "Tempo":
            v = (a.findtext("Value") or "120").split()
            tempos.setdefault(int(a.findtext("Bar") or 0), float(v[0]) * TEMPO_UNIT.get(int(v[1]) if len(v) > 1 else 2, 1.0))

    masters = list(root.find("MasterBars"))
    order, i, start, passes, jumps = [], 0, 0, 1, {}
    while i < len(masters) and len(order) < 20000:  # simple repeats and alternative endings
        mb = masters[i]
        rep = mb.find("Repeat")
        if rep is not None and rep.get("start") == "true" and start != i:
            start, passes = i, 1
        alts = mb.findtext("AlternateEndings")
        if alts and str(passes) not in alts.split():
            i += 1
            continue
        order.append(i)
        if rep is not None and rep.get("end") == "true":
            count = int(rep.get("count") or 2)
            if jumps.get(i, 0) < count - 1:
                jumps[i] = jumps.get(i, 0) + 1
                passes += 1
                i = start
                continue
            jumps[i] = 0
        i += 1

    def quarters(rhythm) -> float:
        q = NOTE_VALUES.get(rhythm.findtext("NoteValue"), 1.0)
        dots = rhythm.find("AugmentationDot")
        if dots is not None:
            n = int(dots.get("count") or 1)
            q *= 2 - 0.5 ** n
        tup = rhythm.find("PrimaryTuplet")
        if tup is not None:
            q *= int(tup.get("den")) / int(tup.get("num"))
        return q

    tempo = tempos.get(0, 120.0)
    clock = 0.0
    notes: list[TabNote] = []
    ringing: dict[int, int] = {}
    for mi in order:
        mb = masters[mi]
        tempo = tempos.get(mi, tempo)
        num, den = (int(x) for x in (mb.findtext("Time") or "4/4").split("/"))
        bar_q = num * 4.0 / den
        spq = 60.0 / tempo
        bar_ids = (mb.findtext("Bars") or "").split()
        keep = not measures or measures[0] <= mi + 1 <= measures[1]
        if keep and bar_slot < len(bar_ids) and bar_ids[bar_slot] in by_id["Bars"]:
            bar = by_id["Bars"][bar_ids[bar_slot]]
            for vid in (bar.findtext("Voices") or "").split():
                voice = by_id["Voices"].get(vid)
                if voice is None:
                    continue
                q = 0.0
                for bid in (voice.findtext("Beats") or "").split():
                    beat = by_id["Beats"][bid]
                    if beat.find("GraceNotes") is not None:
                        continue  # grace notes take no time of their own
                    dur_q = quarters(by_id["Rhythms"][beat.find("Rhythm").get("ref")])
                    onset, dur = clock + q * spq, dur_q * spq
                    for nid in (beat.findtext("Notes") or "").split():
                        note = by_id["Notes"][nid]
                        props = {p.get("name"): p for p in note.iter("Property")}
                        if "String" not in props or "Fret" not in props or "Muted" in props:
                            continue
                        s = int(props["String"].findtext("String"))  # 0 = lowest string
                        fret = int(props["Fret"].findtext("Fret")) + capo
                        tie = note.find("Tie")
                        if tie is not None and tie.get("destination") == "true" and s in ringing:
                            prev = notes[ringing[s]]
                            notes[ringing[s]] = TabNote(prev.onset, onset + dur, prev.midi, prev.string, prev.fret)
                            continue
                        notes.append(TabNote(onset, onset + dur, float(tuning[s] + fret), s, fret))
                        ringing[s] = len(notes) - 1
                    q += dur_q
        clock += bar_q * spq
    return sorted(notes, key=lambda n: (n.onset, n.string)), tags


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

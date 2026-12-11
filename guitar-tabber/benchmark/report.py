"""Markdown comparison tables from benchmark result files."""

from __future__ import annotations

from collections import defaultdict
from itertools import combinations

from .engines import note_from_dict
from .metrics import TrackScore, aggregate, prf, score_track

COLUMNS = ("note_f1", "tab_f1", "tdr", "playable", "onset_f1", "note_off_f1", "chroma_f1",
           "note_p", "note_r", "frame_f1", "frame_tab_f1")
TEXTURES = ("fingerpick", "strum", "single")


def _score(d: dict) -> TrackScore:
    d = dict(d)
    for k in ("frame_pitch", "frame_tab", "playable"):
        if k in d:
            d[k] = tuple(d[k])
    return TrackScore(**d)


def _fmt(v) -> str:
    return "–" if v is None else f"{v:.3f}"


def _rtf(rows) -> str:
    secs = [r["seconds"] for r in rows if r.get("seconds") is not None]
    dur = [r["duration"] for r in rows if r.get("seconds") is not None]
    return f"{sum(secs) / sum(dur):.3f}" if secs and sum(dur) else "–"


def _subsets(rows: list[dict], by: list[str]) -> list[tuple[str, list[dict]]]:
    out = [("all", rows)]
    for tag in dict.fromkeys(list(TEXTURES) + list(by)):  # a tag named twice gets one row
        sub = [r for r in rows if tag in r["tags"]]
        if sub and len(sub) < len(rows):
            out.append((tag, sub))
        elif sub and tag in TEXTURES:
            out[0] = (f"all ({tag})", rows)
    return out


def _contaminated(res: dict) -> bool:
    return res["dataset"] in res.get("trained_on", [])


def render_report(results: list[dict], by: list[str] | None = None) -> str:
    by = by or []
    groups: dict[tuple, list[dict]] = defaultdict(list)
    for res in results:
        if not isinstance(res, dict) or "tracks" not in res or "dataset" not in res:
            continue  # not a run result (e.g. a train-fretter report in the same folder)
        groups[(res["dataset"], res["split"], res["input"])].append(res)

    lines: list[str] = []
    flagged = False
    headline: dict[str, dict[str, str]] = defaultdict(dict)
    head_cols: list[str] = []

    for (dataset, split, inp), group in sorted(groups.items()):
        title = f"{dataset} / {split} / input={inp}"
        scored = [r for res in group for r in res["tracks"] if "score" in r]
        if not scored:
            lines += _agreement(title, group)
            continue
        lines += [f"\n### {title}\n",
                  "| engine | subset | tracks | " + " | ".join(COLUMNS) + " | rtf | errors |",
                  "|---|---|---:|" + "---:|" * (len(COLUMNS) + 2)]
        col_all, col_fp = f"{dataset}/{inp}", f"{dataset}/{inp} fingerpick"
        for res in sorted(group, key=lambda r: r["engine"]):
            mark = " †" if _contaminated(res) else ""
            flagged |= bool(mark)
            ok = [r for r in res["tracks"] if "score" in r]
            errors = sum(1 for r in res["tracks"] if "error" in r)
            for name, rows in _subsets(ok, by):
                agg = aggregate([_score(r["score"]) for r in rows])
                lines.append(f"| {res['engine']}{mark} | {name} | {len(rows)} | "
                             + " | ".join(_fmt(agg[c]) for c in COLUMNS)
                             + f" | {_rtf(rows)} | {errors if name.startswith('all') else ''} |")
                cell = f"{_fmt(agg['note_f1'])} / {_fmt(agg['tab_f1'])}{mark}"
                if name.startswith("all"):
                    headline[res["engine"]][col_all] = cell
                    head_cols.append(col_all)
                if name == "fingerpick" or name == "all (fingerpick)":
                    headline[res["engine"]][col_fp] = cell
                    head_cols.append(col_fp)

    cols = list(dict.fromkeys(head_cols))
    top = []
    if cols:
        top = ["## Headline: note_f1 / tab_f1 (macro mean over tracks)\n",
               "| engine | " + " | ".join(cols) + " |",
               "|---|" + "---|" * len(cols)]
        for eng in sorted(headline):
            top.append(f"| {eng} | " + " | ".join(headline[eng].get(c, "") for c in cols) + " |")
    if flagged:
        lines.append("\n† the engine was trained on this dataset (seen data): do not use these cells to pick a winner.")
    return "\n".join(top + lines)


def _agreement(title: str, group: list[dict]) -> list[str]:
    """No answer key: how much engines agree with each other (note_f1 of one against the other)."""
    notes = {res["engine"]: {r["id"]: r.get("notes") for r in res["tracks"] if r.get("notes") is not None}
             for res in group}
    engines = sorted(notes)
    out = [f"\n### {title} (no answer key: engine agreement, note_f1 between engines)\n"]
    if len(engines) < 2:
        return out + ["Only one engine ran; compare the tabs under results/tabs/ by ear.\n"]
    out += ["| engine A | engine B | tracks | agreement |", "|---|---|---:|---:|"]
    for a, b in combinations(engines, 2):
        vals = []
        for tid in set(notes[a]) & set(notes[b]):
            na = [note_from_dict(d) for d in notes[a][tid]]
            nb = [note_from_dict(d) for d in notes[b][tid]]
            s = score_track(na, nb)
            vals.append(prf(s.note_hits, s.n_ref, s.n_est)[2])
        if vals:
            out.append(f"| {a} | {b} | {len(vals)} | {sum(vals) / len(vals):.3f} |")
    return out

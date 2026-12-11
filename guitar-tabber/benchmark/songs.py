"""Real songs: fetch audio from YouTube, align a published tab to it.

The song list is a JSON file (default ``$GUITAR_TABBER_DATA/songs/songs.json``)::

    [
      {
        "name": "artist-title",                # file name stem, no spaces
        "url": "https://www.youtube.com/watch?v=...",
        "start": "0:12", "end": "1:05",        # optional: the tabbed passage
        "tab": "tabs/artist-title.gp5",        # optional, relative to the list file:
                                               # .gp3/.gp4/.gp5, .gpx (GP6), .gp (GP7/8), .csv
        "track": 0,                            # guitar track in the tab, or a list of
                                               # tracks to merge (all guitars of a band)
        "measures": [1, 24],                   # optional printed bar range
        "source": "UG Guitar Pro ver 1, 4.8* (1.2k ratings)",
        "tab_url": "https://...",              # optional: where to get the tab file
        "tags": ["fingerpick", "acoustic", "full-band"]
      }
    ]

Songs with a tab become scored tracks (tag ``aligned-tab``); songs without one
are listen-and-compare only. Tabs and audio stay on your machine; nothing of
them is committed.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

from .datasets import Track, _tagged, data_dir, load_csv


def manifest_path(path: str | None = None) -> Path:
    return Path(path).expanduser() if path else data_dir() / "songs" / "songs.json"


def _download(url: str, out_dir: Path, start, end) -> tuple[Path, bool]:
    """Returns (audio path, whether it is already clipped to start/end)."""
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
        from guitar_tabber.youtube import download_mp3, parse_time  # claude-main branch

        clip = download_mp3(url, out_dir, start=parse_time(start), end=parse_time(end))
        return clip, bool(start or end)
    except ImportError:
        pass
    if not shutil.which("yt-dlp"):
        raise SystemExit("Need yt-dlp: pip install yt-dlp")
    # YouTube now needs a JS runtime for many videos (HTTP 403 without one);
    # yt-dlp only looks for deno by default, so offer node when that is what we have.
    js = [] if shutil.which("deno") or not shutil.which("node") else ["--js-runtimes", "node"]
    vid = subprocess.run(["yt-dlp", *js, "--get-id", "--no-playlist", url], check=True, capture_output=True,
                         text=True).stdout.strip()
    wav = out_dir / f"{vid}.wav"
    if not wav.exists():
        tmpl = str(out_dir / "%(id)s.%(ext)s")
        subprocess.run(["yt-dlp", *js, "-x", "--audio-format", "wav", "--no-playlist", "-o", tmpl, url], check=True)
    return wav, False


def _to_wav(src: Path, dest: Path, start=None, end=None, already_clipped=False) -> None:
    cmd = ["ffmpeg", "-v", "error", "-y"]
    if not already_clipped and start:
        cmd += ["-ss", str(start)]
    if not already_clipped and end:
        cmd += ["-to", str(end)]
    subprocess.run(cmd + ["-i", str(src), "-ac", "1", "-ar", "44100", str(dest)], check=True)


GP_EXTS = (".gp5", ".gp4", ".gp3", ".gtp")


def _find_tab(path: Path) -> Path:
    """The tab file; a Guitar Pro tab may be saved as any of .gp3/.gp4/.gp5 (same stem)."""
    path = Path(path).expanduser()
    if path.exists() or path.suffix.lower() not in GP_EXTS:
        return path
    for ext in GP_EXTS:
        if path.with_suffix(ext).exists():
            return path.with_suffix(ext)
    return path


def fetch(path: str | None = None, realign: bool = False) -> None:
    from .align import align, read_tab, write_csv

    mpath = manifest_path(path)
    songs = json.loads(mpath.read_text())
    folder = data_dir() / "songs"
    folder.mkdir(parents=True, exist_ok=True)
    raw = folder / "_downloads"
    raw.mkdir(exist_ok=True)
    for song in songs:
        name = song["name"]
        wav = folder / f"{name}.wav"
        # The clip actually applied is recorded next to the wav; a wav made before
        # that (or with other start/end) is rebuilt, and its tab realigned.
        clip_file = folder / f"{name}.clip.json"
        want = {"url": song["url"], "start": song.get("start"), "end": song.get("end")}
        have = json.loads(clip_file.read_text()) if clip_file.exists() else None
        stale = wav.exists() and have != want and (have is not None or want["start"] or want["end"])
        if not wav.exists() or stale:
            print(f"{name}: {'re-clipping' if stale else 'downloading'}", file=sys.stderr)
            got, clipped = _download(song["url"], raw, song.get("start"), song.get("end"))
            _to_wav(got, wav, song.get("start"), song.get("end"), already_clipped=clipped)
            clip_file.write_text(json.dumps(want))
            realign_this = True
        else:
            realign_this = False
        tab = song.get("tab")
        csv = folder / f"{name}.csv"
        tab_path = _find_tab(mpath.parent / tab) if tab else None
        if tab_path and not tab_path.exists():
            # A tab you still have to download yourself (e.g. behind a login): the
            # song runs as listen-and-compare until the file is there.
            hint = f" (get it from {song['tab_url']})" if song.get("tab_url") else ""
            print(f"{name}: tab {tab_path} not found{hint}; listen-and-compare only", file=sys.stderr)
            continue
        if tab_path and (realign or realign_this or not csv.exists()):
            measures = tuple(song["measures"]) if song.get("measures") else None
            notes, tags = read_tab(tab_path, song.get("track", 0), measures)
            aligned, info = align(notes, wav)
            write_csv(aligned, csv)
            info.update({"tab_tags": sorted(tags), "notes": len(aligned), "source": song.get("source")})
            (folder / f"{name}.align.json").write_text(json.dumps(info, indent=1))
            print(f"{name}: aligned {len(aligned)} notes, cost {info['cost']}, "
                  f"{info['snapped']:.0%} snapped to attacks", file=sys.stderr)


def _tab_tuning_tags(tab: Path, track) -> set[str]:
    from .align import read_tab

    try:
        _, tags = read_tab(_find_tab(tab), track)
    except Exception as exc:  # the reference notes still give the tuning (datasets.infer_tuning)
        print(f"could not read the tuning of {tab}: {exc}", file=sys.stderr)
        return set()
    return {t for t in tags if t.startswith(("tuning:", "capo"))} | ({"nonstandard-tuning"} & tags)


def load_songs(path: str | None = None) -> list[Track]:
    mpath = manifest_path(path)
    if not mpath.exists():
        raise SystemExit(f"No song list at {mpath}; see benchmark/songs.py for the format")
    folder = data_dir() / "songs"
    tracks = []
    for song in json.loads(mpath.read_text()):
        wav = folder / f"{song['name']}.wav"
        if not wav.exists():
            print(f"skip {song['name']}: run `python -m benchmark songs` first", file=sys.stderr)
            continue
        csv = folder / f"{song['name']}.csv"
        tags = set(song.get("tags", []))
        info = folder / f"{song['name']}.align.json"
        if info.exists():
            data = json.loads(info.read_text())
            tab_tags = set(data.get("tab_tags", []))
            if song.get("tab") and not any(t.startswith("tuning:") for t in tab_tags):
                # Aligned before tabs recorded their tuning: read just that from the tab.
                tab_tags |= _tab_tuning_tags(mpath.parent / song["tab"], song.get("track", 0))
                data["tab_tags"] = sorted(tab_tags)
                info.write_text(json.dumps(data, indent=1))
            tags |= tab_tags
        ref = load_csv(csv) if csv.exists() else None
        tags.add("aligned-tab" if ref is not None else "unscored")
        tracks.append(_tagged(Track(song["name"], "songs", wav, ref, tags)))
    return tracks

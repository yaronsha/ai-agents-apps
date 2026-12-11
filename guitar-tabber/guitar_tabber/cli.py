"""Command-line interface for guitar-tabber."""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from . import __version__
from .pipeline import run_pipeline


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="guitar_tabber",
        description=(
            "Convert a full-mix MP3/MP4 (guitar + other instruments/vocals) "
            "into ASCII guitar tablature. Uses Demucs for guitar stem "
            "separation, then basic-pitch (or librosa.pyin) for note detection."
        ),
    )
    p.add_argument(
        "input",
        type=Path,
        help="Input audio/video file (MP3, MP4, WAV, ...)",
    )
    p.add_argument(
        "-o",
        "--output",
        type=Path,
        default=None,
        help="Output .tab.txt path (default: <input>.tab.txt)",
    )
    p.add_argument(
        "--skip-separation",
        action="store_true",
        help="Skip Demucs stem separation (use for already-isolated guitar tracks)",
    )
    p.add_argument(
        "--keep-stems",
        action="store_true",
        help="Save the separated guitar stem WAV next to the input file",
    )
    p.add_argument(
        "--model",
        default="htdemucs_6s",
        help="Demucs model name (default: htdemucs_6s with dedicated guitar stem)",
    )
    p.add_argument(
        "--device",
        default="cpu",
        choices=("cpu", "cuda"),
        help="Torch device for Demucs (default: cpu)",
    )
    p.add_argument(
        "--engine",
        default="basic-pitch",
        choices=("basic-pitch", "pyin"),
        help=(
            "Note detector: basic-pitch hears chords and fingerpicking (default); "
            "pyin follows a single melody line"
        ),
    )
    p.add_argument(
        "--tuning",
        default="standard",
        help=(
            "Guitar tuning: standard, eb (half step down), d (whole step down), drop-d, "
            "drop-c#, drop-c, c, open-g, open-d, open-e, dadgad; six notes low to high "
            "like 'D2 A2 D3 G3 B3 E4'; or auto to detect standard/eb/d/drop-d (default: standard)"
        ),
    )
    p.add_argument(
        "--capo",
        type=int,
        default=0,
        help="Capo fret; tab frets count from the capo (default: 0)",
    )
    p.add_argument(
        "-v",
        "--verbose",
        action="store_true",
        help="Verbose logging",
    )
    p.add_argument(
        "--version",
        action="version",
        version=f"%(prog)s {__version__}",
    )
    return p


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(levelname)s %(name)s: %(message)s",
    )
    # Keep third-party DEBUG noise down even with -v
    for noisy in ("numba", "numba.core", "filelock", "urllib3", "httpx", "httpcore", "httpx2", "httpcore2", "huggingface_hub"):
        logging.getLogger(noisy).setLevel(logging.WARNING)

    if args.tuning.strip().lower() != "auto":
        from .tuning import parse_tuning

        try:
            parse_tuning(args.tuning)
        except ValueError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 1
    if not 0 <= args.capo < 24:
        print("error: --capo must be between 0 and 23", file=sys.stderr)
        return 1

    if not args.input.exists():
        print(f"error: input not found: {args.input}", file=sys.stderr)
        return 1

    try:
        result = run_pipeline(
            args.input,
            skip_separation=args.skip_separation,
            keep_stems=args.keep_stems,
            output_tab_path=args.output,
            demucs_model=args.model,
            device=args.device,
            engine=args.engine,
            tuning=args.tuning,
            capo=args.capo,
        )
    except Exception as exc:
        logging.exception("Pipeline failed")
        print(f"error: {exc}", file=sys.stderr)
        return 2

    print(result.tab)
    print()
    print(f"(detected {result.note_count} notes)")
    if result.guitar_stem_path:
        print(f"(guitar stem saved: {result.guitar_stem_path})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

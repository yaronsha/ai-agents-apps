"""Fret mappers to compare with --fretter plugin:benchmark.fretters:NAME (issue #92).

handtuned: the decoder with fretboard.py's hand-tuned costs (the app before #92).
learned:   the decoder with the model in $GUITAR_TABBER_FRET_MODEL, else the shipped one.
"""

from __future__ import annotations

from guitar_tabber.fret_decoder import FretModel, load_model

from .engines import _app_fret, note_from_dict, note_to_dict


def _run(notes: list[dict], model: FretModel) -> list[dict]:
    return [note_to_dict(n) for n in _app_fret([note_from_dict(d) for d in notes], model)]


def handtuned(notes: list[dict]) -> list[dict]:
    return _run(notes, FretModel())


def learned(notes: list[dict]) -> list[dict]:
    return _run(notes, load_model())

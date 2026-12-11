# guitar-tabber benchmark: metrics and rules

This is the judge for any music-to-tab pipeline proposed for guitar-tabber.
Every engine is scored by the same code (`benchmark/metrics.py`) on the same
tracks, and results land in one comparable table.

## Note matching

A reference note and an estimated note can match only one-to-one. Matching is a
**maximum bipartite matching** (as in `mir_eval.transcription`, including its rounding of time differences to 0.1 ms; `note_f1`, `note_off_f1` and `onset_f1` agree with mir_eval exactly), so a greedy
order can never cost an engine a hit.

| constant | value | meaning |
|---|---|---|
| onset tolerance | 50 ms | \|ref onset − est onset\| ≤ 50 ms |
| pitch tolerance | 50 cents | \|ref MIDI − est MIDI\| ≤ 0.5 |
| offset tolerance | max(50 ms, 20% of ref duration) | only for `note_off_f1` |
| frame hop | 10 ms | frame-level metrics |
| chord window | 50 ms | notes starting this close are one hand shape (`playable`) |
| max stretch | 5 frets | fretted notes of one hand shape (`playable`) |

## Metrics (all 0..1, higher is better)

| column | what counts as a hit | why it matters |
|---|---|---|
| `onset_f1` | onset matches, any pitch | rhythm / note splitting (re-plucks, fast runs) |
| `note_f1` | onset **and** pitch match | **primary pitch metric** (= mir_eval "Onset F1", no offset) |
| `note_p`, `note_r` | precision / recall of `note_f1` | `1 − note_p` = ghost notes (e.g. bleed in a separated stem) |
| `note_off_f1` | onset, pitch and offset match | note lengths (let-ring vs. muted) |
| `chroma_f1` | onset and pitch class match (octave ignored) | `chroma_f1 − note_f1` = octave errors |
| `tab_f1` | onset **and** same string **and** same fret | **primary tab metric**: what the user reads |
| `tdr` | `tab hits / note hits` | tab disambiguation rate: given the right pitch, how often the right string was chosen |
| `playable` | share of estimated hand shapes that are physically playable | a *different but valid* fingering still scores here, a wrong-but-matching one does not |
| `frame_f1` | 10 ms frames, active pitch sets | comparable to papers (TabCNN, FretNet report frame metrics) |
| `frame_tab_f1` | 10 ms frames, active (string, fret) sets | same, for tablature |
| `rtf` | processing seconds / audio seconds | speed on the machine that ran it (lower is better) |

A hand shape is `playable` when every (string, fret) really sounds the note's
pitch, no string is used twice, and fretted notes (open strings excluded) span
at most 5 frets. A different string choice than the reference loses `tab_f1`
but keeps `note_f1` and `playable`, so "valid alternative fingering" and
"wrong note" are told apart.

**Tunings and capo.** Reference frets count from the nut (a capo's fret is
included). Each track carries its tuning and capo: from its tab file (Guitar Pro
tabs record both, as `tuning:` and `capo:` tags), else read off the reference
notes (midi - fret per string), else standard. A `custom:DIR` track can name
its tuning in `<name>.tuning` next to the audio (a tuning name or six notes,
optionally `capo N` on a second line); CSV/JAMS labels without a midi column are
then read in that tuning. Merging Guitar Pro tracks whose tunings or capos differ
is refused. `run --tuning` decides what the
app's fretter is told: `ref` (default, the track's own tuning and capo),
`standard`, `auto` (the app detects standard/eb/d/drop-d from the notes, no
capo), or a tuning name / six notes. A mode other than `ref` is added to the
engine name (`basic-pitch@auto`). `playable` checks frets against the tuning
the engine used.

`tab_f1`, `tdr`, `frame_tab_f1` are computed only on datasets whose labels carry
string/fret (synthetic, GuitarSet, GuitarSet-in-mix, EGSet12, custom with
string/fret). Slakh has pitch labels only, so its tab columns are blank.

**Aggregation:** each metric is computed per track, then averaged over tracks
(macro average; each track counts once). Raw hit counts per track are saved in
the results JSON, so pooled (micro) numbers can be recomputed.

## Datasets and splits

| dataset | audio | labels | licence |
|---|---|---|---|
| `synthetic` | public-domain tunes rendered with sampled nylon/steel/electric guitars (FluidSynth) | string + fret | repo / MIT soundfont |
| `guitarset` | 360 real acoustic recordings, 6 players, 5 styles, comp + solo (mono mic by default) | string + fret (hexaphonic pickup) | CC BY 4.0 |
| `guitarset-mix` | GuitarSet guitar laid over MUSDB18 drums + bass + vocals at a fixed SNR (default 0 dB) | GuitarSet string + fret | CC BY 4.0 + MUSDB18 non-commercial |
| `slakh` | BabySlakh (20 songs) or full Slakh2100: full multi-instrument mixes | guitar MIDI pitches (no strings) | CC BY 4.0 |
| `egset12` | 12 real electric guitar solos | JAMS (string + fret when present) | CC BY 4.0 |
| `songs` | real songs from YouTube (your song list), clipped to the tabbed passage | a well-rated published Guitar Pro tab, auto-aligned to the recording (approximate, see below) | yours, stays local |
| `custom:DIR` | your own recordings (`song.wav` + `song.jams` or `song.csv`) | whatever the file gives | yours |

**Training-data leakage.** Many candidate models were trained on GuitarSet
(basic-pitch, TabCNN, FretNet, Guitab, YourMT3+) and some on Slakh. Every
engine declares `trained_on`; table cells where the engine has seen the
dataset are marked †. Pick winners on unseen data: `egset12`, `songs`,
`custom`, and `synthetic`.

**Real songs and their answer keys.** `python -m benchmark songs` downloads each
song in the list, reads its tab (Guitar Pro 3–8: .gp3/.gp4/.gp5/.gpx/.gp, or CSV; several guitar tracks can be merged), unrolls repeats,
and aligns it to the recording with chroma + attack DTW, snapping notes to
detected attacks. `python -m benchmark align-check` measures that alignment on
time-warped synthetic tunes (late start, 12% slower, rubato): on the current
code 59–96% of onsets land within 50 ms, median error 10–36 ms, worst on long
runs of one repeated note. So song scores have a ceiling below 1.0 that is
the same for every engine: compare engines on songs, don't read the absolute
numbers as accuracy. Songs with no tab run as listen-and-compare: the report
shows how much engines agree and writes each engine's tab to
`results/tabs/<song>/`.

**Splits (GuitarSet and GuitarSet-mix):** `dev` = players 00–04, `test` =
player 05, `all`. Tune pipelines on `dev`; report `test` so nobody overfits
the judge. Other datasets have only `all`.

**Texture subsets.** Every track is also tagged from its reference notes, so
any dataset can report fingerpicking separately:

* `strum`: at least 40% of notes belong to groups of ≥3 strings struck within 60 ms
* `single`: less than 25% of the sounding time has two or more notes
* `fingerpick`: everything else (polyphonic, but notes are mostly plucked apart)

GuitarSet tracks also get `comp` / `solo` and their style (`bossa`, `funk`,
`jazz`, `rock`, `singer-songwriter`).

## Input: full mix or separated stem

`--input mix` (default) feeds each engine the track audio as is.
`--input stem` first runs the app's Demucs separation (`htdemucs_6s`, guitar
stem) once per track, caches the stem, and feeds **that same stem to every
engine**, built in, plug-in or external. Report mix datasets (`guitarset-mix`,
`slakh`) both ways, so the cost and benefit of separation is visible.
`guitarset` and `guitarset-mix` use the same track ids, so the same
performance can be compared clean vs. inside a band.

## How to plug in an engine

Three ways, all scored identically:

1. **Built-in**: `basic-pitch`, `pyin` (the app's own engines), and
   `oracle-fretting` (reference pitches through the app's fret mapper: the
   tab ceiling if note detection were perfect).
2. **Python plug-in**: `--engine plugin:my_pkg.my_module:transcribe`, where
   `transcribe(wav_path: pathlib.Path) -> list[dict]`.
3. **Predictions folder** (for models that need their own venv, e.g. YourMT3+,
   FretNet, MT3): `--engine predictions:DIR`. Get the audio list with
   `python -m benchmark tracks --dataset guitarset --split test [--input stem]`
   (prints `track_id <TAB> audio path`), write
   `DIR/<track_id>.json` per track, then run the benchmark.

A note is `{"onset": s, "offset": s, "midi": float, "string": 0-5 | null,
"fret": int | null}` (string 0 = low E). A file may be a list of notes or
`{"notes": [...], "seconds": processing_time}`. Notes without string/fret are
fingered by the app's fret mapper and the engine is labelled `+appfret`, so a
pitch-only model can still be compared on tab metrics (pass `--no-fill-tab` to
skip that).

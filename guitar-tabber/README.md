# Guitar Tabber

Convert an MP3/MP4 of a **full song** (guitar + other instruments + vocals) into
**ASCII guitar tablature**.

Pipeline:

1. **Extract** audio with `ffmpeg` (mono WAV)
2. **Separate** a guitar stem with **Demucs** (`htdemucs_6s` → dedicated `guitar` stem; falls back to `other` on 4-stem models)
3. **Detect** notes with Spotify's **basic-pitch** (polyphonic: chords and fingerpicking), filtering out overtone ghosts and ringing-string re-triggers. `--engine pyin` uses monophonic **librosa.pyin** instead
4. **Map** MIDI pitches to the fretboard of the chosen tuning (standard EADGBE unless `--tuning`/`--capo` say otherwise), choosing hand positions over the whole sequence
5. **Emit** ASCII tablature to stdout and `<input>.tab.txt`

## System requirements

- Python 3.10+ (Linux Mint 21.x / Ubuntu 22.04 default of 3.10 works; macOS too). Chord and fingerpicking detection (basic-pitch) needs Python 3.10 or 3.11; on 3.12+ it falls back to single-note pyin
- [ffmpeg](https://ffmpeg.org/) on `PATH`
  - Linux Mint/Ubuntu: `sudo apt install ffmpeg libsndfile1 python3-venv`
  - macOS: `brew install ffmpeg`
- ~2–4 GB disk for Demucs model weights (downloaded on first run)
- CPU is fine; CUDA optional via `--device cuda`

## Install

```bash
cd guitar-tabber
./setup.sh                 # creates .venv, installs torch + requirements
source .venv/bin/activate
```

Manual equivalent:

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install --upgrade pip setuptools wheel
# Linux without GPU (smaller CPU wheel); on macOS just `pip install torch torchaudio`
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
pip install -r requirements.txt
```

## Usage

```bash
# Full mix (runs Demucs guitar separation, then tab generation)
python -m guitar_tabber path/to/song.mp3
# or
python main.py path/to/song.mp4

# Already-isolated guitar track — skip Demucs
python -m guitar_tabber path/to/guitar_only.wav --skip-separation

# Keep the separated guitar stem next to the input
python -m guitar_tabber path/to/song.mp3 --keep-stems -v

# Choose Demucs model / device
python -m guitar_tabber song.mp3 --model htdemucs_6s --device cpu

# Other tunings and capo: names (eb, d, drop-d, drop-c#, drop-c, c, open-g,
# open-d, open-e, dadgad), six notes low to high, or auto (standard/eb/d/drop-d)
python -m guitar_tabber come_as_you_are.mp3 --tuning d
python -m guitar_tabber song.mp3 --tuning "D2 A2 D3 G3 B3 E4" --capo 2
python -m guitar_tabber song.mp3 --tuning auto
```

With a capo, tab frets count from the capo, as printed tabs do. `--tuning auto`
looks at the bass: if open D2 is played at least about 0.6 times as often as E2
it picks D standard or drop D (whichever is easier to finger), else the same
test for Eb2 picks Eb, otherwise standard. A song that never plays its open low string stays in standard, and a
capo is never detected, so give the tuning and capo when you know them.

Output example:

```
e|-----------|
B|-----------|
G|-----------|
D|-----------|
A|--0-----0--|
E|-----------|
```

A `.tab.txt` file is also written beside the input (or to `-o`).

## Benchmark: compare music-to-tab engines on real recordings

`benchmark/` scores any engine (the built-in ones, a Python plug-in, or a
folder of predictions from a model in another environment) on real guitar
recordings with string/fret labels, and prints one comparison table. Metric
definitions and rules: [`benchmark/METRICS.md`](benchmark/METRICS.md).

```bash
pip install -r benchmark/requirements.txt
export GUITAR_TABBER_DATA=~/guitar-tabber-data      # where datasets go (this is also the default)

python -m benchmark download guitarset              # ~700 MB, CC BY 4.0
python -m benchmark download musdb18 babyslakh egset12   # band backings, full mixes, electric solos

python -m benchmark run --dataset guitarset --split test --engine basic-pitch --engine pyin
python -m benchmark run --dataset guitarset-mix --split test --input both --device mps \
    --engine basic-pitch --engine predictions:~/preds/yourmt3
python -m benchmark run --dataset songs --engine basic-pitch   # your YouTube songs + tabs
python -m benchmark report --write results.md                  # every saved run in one table
```

On Yaron's Mac mini the datasets are already in `~/guitar-tabber-data` (about 13 GB
unpacked). `download` skips anything already there, so rerunning it is safe and does
not fetch the data again. The zip files in `*/_archives/` can be deleted after unpacking.

### String and fret choice (fret decoder)

`guitar_tabber/fret_decoder.py` picks a string and fret for every note with a
Viterbi search over fingerings and hand positions. Its costs are weighted
features. The weights, plus a table of which string players use for each pitch,
live in `guitar_tabber/data/fret_model.json`. That table was learned from 44
top-rated Guitar Pro song tabs. If the file is missing, the decoder falls back to
the hand-tuned costs. Retrain it or compare variants with:

```bash
python -m benchmark train-fretter --no-guitarset --tabs ~/guitar-tabber-data/train-tabs \
    --epochs 0 --fix prior=0.5 --fix open_up=1.2 --out /tmp/m.json   # tabs = Guitar Pro/JAMS/CSV
python -m benchmark run --dataset songs --engine oracle-fretting --fretter model:/tmp/m.json
python -m benchmark run --dataset songs --engine oracle-fretting --fretter model:default  # hand-tuned
```

`train-fretter` without `--no-guitarset` also learns from GuitarSet (players
00-04). Without `--epochs 0` it tunes every weight with a structured perceptron.
Neither helped on real songs (issue #92). Never put the benchmark songs' tabs in
a training folder. Files whose names match a benchmark song are skipped.

Synthetic tunes need FluidSynth and a General MIDI soundfont
(`brew install fluid-synth` on macOS, then `export GUITAR_TABBER_SOUNDFONT=/path/to/FluidR3_GM.sf2`).

## Synthetic end-to-end test (no real guitar file needed)

```bash
source .venv/bin/activate
python tests/generate_test_audio.py

# Isolated open-A tone (~110 Hz) — should map near open A string (A0)
python -m guitar_tabber tests/fixtures/open_a.wav --skip-separation -v

# Mixed synthetic “song” (guitar + bass + noise + fake vocal)
# First run downloads Demucs weights (can take several minutes)
python -m guitar_tabber tests/fixtures/mixed_demo.mp3 --keep-stems -v
```

## Accuracy check

`tests/evaluate_accuracy.py` renders public-domain tunes with known tabs
(`tests/reference_songs.py`) through sampled nylon, steel and clean-electric
guitars and scores onset / pitch / tab F1:

```bash
sudo apt install fluidsynth fluid-soundfont-gm && pip install mido
python tests/evaluate_accuracy.py                # default engine
python tests/evaluate_accuracy.py --engine pyin -v romanza_poly
```

## Honest limitations

| Area | Reality |
|------|---------|
| **Stem separation** | Demucs quality varies by mix. Guitar often bleeds into `other`/`vocals`; drums/bass can leak into the guitar stem. `htdemucs_6s` helps but is not perfect. |
| **Polyphony** | basic-pitch hears chords and fingerpicking, but dense strummed chords still lose notes, and loud overtones can occasionally appear as extra notes an octave up. `--engine pyin` is monophonic and only suits single-note lines. |
| **Recording quality** | Distortion, heavy FX, room noise, and low bitrate hurt accuracy. Clean DI or close-mic acoustic works better than a phone recording of a live band. |
| **Electric vs acoustic** | Both are accepted, but noise floors and timbre differ; aggressive amp gain confuses pitch trackers. |
| **Expression** | Bends, slides, vibrato, harmonics, palm mutes, and whammy tricks are **not** notated — you get fretted pitch snapshots. |
| **Tuning** | Standard EADGBE at A=440 unless you pass `--tuning` / `--capo`. `--tuning auto` tells D and Eb tunings apart from standard only when low notes or open-string shapes show it; it does not detect a capo. |
| **Fret choice** | Ambiguous pitches prefer **lower frets / open strings**. Alternate positions (e.g. 5th-fret A vs open A) may not match the original fingering. |
| **Timing / rhythm** | Tab frames are one column per detected note, not strict rhythmic notation. No time signature or beat grid. |
| **Speed / resources** | Demucs on CPU is slow for long tracks. Prefer short clips while experimenting. |

## Project layout

```
guitar-tabber/
  main.py
  requirements.txt
  README.md
  guitar_tabber/
    __main__.py      # python -m guitar_tabber
    cli.py
    pipeline.py      # extract → separate → pitch → tab
    audio.py
    separation.py    # Demucs
    pitch.py         # librosa.pyin (monophonic engine)
    polyphonic.py    # basic-pitch (default engine) + guitar artifact filters
    fretboard.py     # MIDI ↔ frets
    tab.py           # ASCII formatter
  tests/
    generate_test_audio.py
    fixtures/        # created by the generator
```

## License

Demo / research tool. Demucs and model weights are subject to their own licenses (Facebook Research / Meta Demucs).

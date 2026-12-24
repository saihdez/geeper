<!-- Bajado de https://craft.wiki/apps/loopcraft/workflows/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Workflows

On a Mac, use **⌘** in place of **Ctrl** in keyboard shortcuts.

## Core windows and shortcuts

LoopCraft organises a project around four main windows, each reachable with a function key:

- **Playlist (`F5`)**: arrange pattern, audio and automation clips along the song timeline.

- **Channel rack (`F6`)**: program step-sequencer beats, manage instrument channels, group and filter rows, and adjust per-step velocity, pan, pitch and shift in the graph editor.

- **Piano roll (`F7`)**: compose melodies, chords and basslines on a note grid with a velocity, pan and fine-pitch event lane underneath.

- **Mixer (`F9`)**: balance tracks, add up to ten effects per track, configure sends and sidechains, and monitor peak and loudness levels.

Press **Space** to play or stop, **L** to toggle **PAT** (pattern) and **SONG** (playlist) mode, **F4** to create a new pattern, and **Ctrl+Z** to undo.

## Piano roll and channel tools

- **Drawing and editing**: switch between draw, paint, delete, mute, select and slice tools; stamp chords and scale runs; highlight, limit or snap to a musical scale; view ghost notes from other channels; and draw slide notes.

- **Tools menu**: quantise, legato, staccato, arpeggiate, strum, chop, thin out, glue, flip, transpose, randomise, humanise and scale levels, plus an LFO for the event lane.

- **Channel settings**: configure cut groups (for example, a closed hi-hat choking an open one), mono with portamento, polyphony limits, a channel arpeggiator, note echoes, time shift, key range, velocity response and multi-channel layering.

- **Playing in notes**: use your computer keyboard as a two-octave piano, the on-screen touch controller, or a MIDI keyboard with metronome, count-in, loop recording, step entry and score log.

## Playlist, audio clips and automation

- **Arranging**: place, copy-drag, slice, resize and mute pattern, audio and automation clips across multiple arrangements in one project. Add markers that loop, jump, pause, stop or skip, and draw tempo or time-signature changes along the ruler.

- **Audio clips and Audio editor**: adjust clip gain, fades (linear, equal power or S-curve), reverse, pitch, tempo-synced time-stretch, crossfades, slip editing, transient chopping, silence stripping and track freeze/unfreeze. Open a sample in the built-in **Audio editor** for non-destructive cutting, fading, LUFS or peak normalisation, click repair, gain envelopes and spectrogram inspection.

- **Automation**: create automation clips for faders, knobs, sends, effect switches, note settings and tempo using six curve shapes, optional LFO modulation and live parameter recording. Right-click any knob or fader to link it to a MIDI controller.

- **Performance mode**: turn playlist clips into launchable pads and scenes quantised to the beat or bar, trigger them from a MIDI controller, and record the performance back into the arrangement.

## Instruments, effects and mixer

- **Sixteen built-in instruments**: Sampler (with regions, loop points, filters, envelopes, LFO and time-stretch), Triple Osc, Drum Synth, Bass Line, Drum Machine, Drum Pads (16 pads), Pluck, FM Synth, Super Saw, Wavetable, Additive (32 partials), SoundFont 2 Player (`.sf2`), Slicer, Granular, String Ensemble and Noise & Tone.

- **Thirty-three built-in effects**: parametric and graphic EQs, reverbs (including convolution), delays, compressors (multiband and sidechain), gate, limiter and maximizer, distortion, chorus/flanger/phaser, pitch and frequency shifters, stutter, vocoder, lo-fi, stereo imager, peak controller, spectrum analyser, BS.1770 loudness meter and tuner — each with factory presets.

- **Third-party plugins**: scan and load installed **CLAP** and **VST3** instruments and effects via **Options › Manage plugins**. Each plugin file is scanned out of process so a misbehaving plugin does not crash LoopCraft.

- **Mixer routing**: unlimited insert tracks routed to the master or to send/sidechain tracks, with automatic plugin delay compensation and `.loopmix` track-state presets.

## Import and export formats

| Kind | Imports | Exports |
| --- | --- | --- |
| Projects | `.loopproj`, zipped loop packages (`.zip`) | `.loopproj`, zipped loop packages (`.zip`) |
| Audio | WAV, AIFF, FLAC, MP3, Ogg Vorbis, AAC/M4A, ALAC, CAF, MKV/WebM audio | WAV (16/24-bit, 32-bit float), FLAC (16/24-bit), MP3, Ogg Vorbis (desktop), stems |
| MIDI | Standard MIDI Files (`.mid`, formats 0, 1 and 2) | Standard MIDI Files (format 0 or 1, as written or expanded) |
| Instruments | SoundFont 2 (`.sf2`) | — |
| States | Mixer tracks (`.loopmix`), channels (`.loopchan`) | Mixer tracks (`.loopmix`), channels (`.loopchan`) |

Exports and bounces run in the background so you can keep working while LoopCraft renders.

## Use it with an AI assistant

> **New to this?:** [Connect an AI assistant](https://craft.wiki/apps/connect-ai/overview/) walks you through setting up an MCP server step by step.

LoopCraft’s command-line tool, `loopcraft-cli`, includes an [MCP](https://modelcontextprotocol.io) server (`loopcraft-cli mcp`) so Claude and other AI assistants can inspect project state, sequence drums, write notes, arrange clips, tweak mixer effects, run scripts and render audio.

- **Windows and macOS Developer Builds**: nightly archives do not bundle the CLI yet, so [build `loopcraft-cli` from source](https://craft.wiki/apps/loopcraft/install-update/#build-from-source) first.

- **Linux nightly packages**: `.deb`, `.rpm` and Arch nightly packages install the binary as `loopcraft-nightly-cli` — use `loopcraft-nightly-cli` in place of `loopcraft-cli` below.

Add it to Claude Code:

```
claude mcp add loopcraft -- loopcraft-cli mcp
```

### Drive the open desktop window

By default, `loopcraft-cli mcp` runs in a private headless session. To let an assistant drive the window you have open on screen (adding UI widget inspection, click/drag/key input and screenshots):

1.
Start the desktop app with its local control socket enabled:

```
loopcraft --control 9878
```

2.
Bridge the MCP server to that port:

```
loopcraft-cli mcp --bridge 9878
```

The control socket listens on `127.0.0.1` only and has no authentication, so only enable `--control` on a trusted machine.

## Command-line workflows and scripts

`loopcraft-cli` works directly in shell scripts and automation pipelines, and `.loopscript` files run sequences of LoopCraft commands atomically as a single undo step (you can record one from the app with **Tools › Scripts › Record macro**).

| Command | What it does |
| --- | --- |
| `commands [--json]` | List every engine command and its parameters |
| `info <project \| --demo>` | Print a project’s full state as JSON |
| `run [project \| --demo] [-c ...] [--script file] [--save]` | Execute commands or `.loopscript` files and print JSON-line results |
| `render <project \| --demo> -o <out> \| --stems <dir>` | Render to WAV, FLAC or MP3, or export per-track WAV stems |
| `convert <in> <out>` | Decode audio to WAV, import MIDI to `.loopproj`, or export `.loopproj` to MIDI |
| `mcp [project \| --demo] [--bridge <port>]` | Start the MCP stdio server (headless or bridged to the desktop app) |
| `control <port> <method> [json params]` | Send a single JSON control-channel request to a running app |

Example rendering the built-in **First Light** demo song to a normalised 16-bit FLAC file without opening a window:

```
loopcraft-cli render --demo -o first-light.flac --bits 16 --normalize -1
```

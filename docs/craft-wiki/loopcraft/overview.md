<!-- Bajado de https://craft.wiki/apps/loopcraft/overview/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# LoopCraft

LoopCraft is a desktop music production studio and beat maker built around a pattern-based workflow. You program beats in the **Channel rack**, write melodies and chords in the **Piano roll**, arrange patterns, audio and automation clips in the **Playlist**, and balance everything in the **Mixer** with built-in instruments, effects and third-party CLAP or VST3 plugins. It runs offline with no account or cloud dependency on Windows, macOS, Linux and FreeBSD. It is free and open source (MIT or Apache-2.0), and made by the ArtCraft team.

> **Early and changing fast:** LoopCraft is in active development and does not have a stable release yet. Developer Builds (nightlies) are available through ArtCraft Launcher and GitHub Releases, or you can build from source. Expect missing pieces, keep copies of your work, and report bugs on [GitHub](https://github.com/storytold/loopcraft/issues) or [Discord](https://discord.gg/artcraft).

## What it does

- **Channel rack and step sequencer**: program drums up to four bars per pattern with swing, step fills, per-step velocity, pan, pitch and shift, plus channel cut groups, arpeggiators, note echoes and layering.

- **Piano roll**: draw, paint, slice and select notes; stamp chords and scale runs; snap to scales; use slide notes, ghost notes, quantise, strum, chop, humanise and a velocity, pan and fine-pitch event lane.

- **Playlist, automation and performance**: arrange pattern, audio and automation clips with tempo and time-signature changes, markers, slip editing, transient chopping, track freeze and a live **Performance mode** for launching clips and scenes.

- **Instruments, effects and mixer**: sixteen built-in instruments (Sampler, Triple Osc, Drum Synth, Bass Line, Drum Machine, Drum Pads, Pluck, FM Synth, Super Saw, Wavetable, Additive, SoundFont 2 player, Slicer, Granular, String Ensemble and Noise & Tone), thirty-three effects with factory presets, CLAP and VST3 plugin hosting, a multi-track mixer with sends, sidechains and plugin delay compensation, and a non-destructive audio editor.

- **Headless CLI, scripts and AI automation**: `loopcraft-cli` renders songs and stems, converts audio and MIDI, runs `.loopscript` macros and serves an MCP server, either headlessly or bridged to the open desktop window.

## Your files

LoopCraft saves your work in plain-JSON **.loopproj** project files, and can pack a project together with all its samples into a single zipped loop package (**.zip**). Mixer track states (`.loopmix`) and channel states (`.loopchan`) can also be saved and reused.

It imports **WAV**, **AIFF**, **FLAC**, **MP3**, **Ogg Vorbis**, **AAC/M4A**, **ALAC**, **CAF** and **MKV/WebM** audio, **SoundFont 2** (`.sf2`) instruments and **Standard MIDI Files** (`.mid`), and exports **WAV**, **FLAC**, **MP3**, **Ogg Vorbis** (on desktop), per-track or per-channel **stems** and **MIDI**.

## What you need

- Windows (64-bit), macOS (Apple silicon for Developer Builds), Linux (`x86_64` or `aarch64`), or FreeBSD 15.1 or later.

- No account or internet connection required to run.

## Guides

- [Getting started](https://craft.wiki/apps/loopcraft/getting-started/): install LoopCraft, play a built-in demo song, program your first beat and export audio.

- [Install and update](https://craft.wiki/apps/loopcraft/install-update/): install Developer Builds through ArtCraft Launcher, download packages by hand, or build from source.

- [Workflows](https://craft.wiki/apps/loopcraft/workflows/): channel rack, piano roll, playlist, automation, instruments, mixer, scripts, the CLI and AI assistants.

- [Troubleshooting](https://craft.wiki/apps/loopcraft/troubleshooting/): fix common audio, MIDI and startup issues and check current limitations.

[LoopCraft on GitHub](https://github.com/storytold/loopcraft)

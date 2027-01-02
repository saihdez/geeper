<!-- Bajado de https://craft.wiki/apps/loopcraft/troubleshooting/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Troubleshooting

## No sound

Work down this checklist if playback moves without producing audio:

1. **Check PAT vs SONG mode**: press **L** to switch between **PAT** (selected pattern) and **SONG** (playlist). In **SONG** mode, an empty playlist plays nothing.

2. **Check mutes and solos**: look at the lights on the Channel rack, Playlist tracks and Mixer strips — a solo anywhere silences all other tracks.

3. **Check routing and master volume**: make sure the master knob in the toolbar is turned up and that the selected mixer track is routed to the master strip.

4. **Check missing samples**: a Sampler whose audio file was moved displays **not found — click to replace** on its waveform bar and stays silent.

5. **Check the audio device**: open **Options › Audio settings** to verify the output device, press **Rescan devices** after plugging in an interface, and click **Test tone**. If audio crackles, increase the buffer size on the same tab.

## LoopCraft doesn’t open

If the window fails to open, check that your graphics driver is up to date. On Linux Wayland sessions, if a window fails to initialise or file dialogs misbehave, try launching under XWayland:

```
WAYLAND_DISPLAY= loopcraft
```

If you are running on a headless machine or virtual machine without a GPU, you can still use `loopcraft-cli` to inspect projects, run commands or scripts, convert MIDI and render audio.

## Recorded audio or MIDI issues

- **Recorded audio is consistently early or late**: open **Options › Audio settings**, connect output to input and click **Measure round trip** with transport stopped, or enter a manual **Recording offset** (positive values pull takes earlier).

- **Input monitoring switches off**: the input and output devices are running at different sample rates. Match both devices’ sample rates in your system sound settings or pick the output’s rate under **Sample rate**.

- **MIDI keyboard does nothing**: enable its port under **Options › MIDI settings** (click **Rescan devices** after plugging it in). Knobs and faders must be linked first, and **Options › Enable MIDI remote control** must be on.

- **FreeBSD MIDI**: FreeBSD builds do not support MIDI ports because the underlying MIDI library has no FreeBSD backend.

## Crash recovery, missing samples and fonts

- **After a crash**: while a project has unsaved changes, LoopCraft saves a recovery copy (`autosave.loopproj`) every 15 seconds and offers **Recover your work?** on the next launch. Earlier saves are also kept as backups under **Options › File settings**.

- **Moved project files**: `.loopproj` files reference samples by path. Use **File › Export › Zipped loop package…** to bundle a project and its samples into one portable `.zip` archive.

- **Non-Latin names show as boxes**: published desktop builds include [craft-fonts](https://github.com/storytold/craft-fonts). If you built from source without setting `CRAFT_FONTS_DIR`, rebuild with `craft-fonts` so those glyphs render properly (your text is preserved in the project either way).

## Current limitations

LoopCraft is in active early development (early alpha). A few notable items are still in progress on the roadmap:

- Third-party plugin parameter automation and VST3 hosting on macOS.

- Broader built-in instrument and effect libraries and playlist track grouping.

- Real-world hardware validation of audio recording, latency compensation and MIDI I/O across all desktop platforms.

- A hosted WebAssembly browser app (the web build compiles locally, but is not hosted yet).

- Full keyboard-only note and clip editing and screen-reader testing.

See [ROADMAP.md](https://github.com/storytold/loopcraft/blob/main/ROADMAP.md) and the [user manual](https://github.com/storytold/loopcraft/blob/main/docs/manual/README.md) in the repository for detailed current status and per-window limits.

## Still stuck?

- Open **Help › Diagnostics** to copy your version, OS and audio device summary, and check **Options › Debugging log** for recent command errors.

- Ask in the [ArtCraft Discord](https://discord.gg/artcraft).

- [Report a bug on GitHub](https://github.com/storytold/loopcraft/issues). Include your diagnostics output (or commit hash if built from source) and, if possible, a minimal `.loopproj` file that reproduces the issue.

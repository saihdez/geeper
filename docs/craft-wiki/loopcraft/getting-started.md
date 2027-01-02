<!-- Bajado de https://craft.wiki/apps/loopcraft/getting-started/ el 2026-12-16 con «pnpm craft-wiki». Texto de Craft Wiki, CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). No editar a mano. -->

# Getting started

## 1. Install LoopCraft

The quickest way to try LoopCraft is [ArtCraft Launcher](https://github.com/storytold/craft-launcher/releases/latest):

1. Open ArtCraft Launcher and enable **Developer Builds** if LoopCraft is not yet listed under stable releases.

2. Find **LoopCraft** and press **Install**.

To download a nightly package by hand or build from source, see [Install and update](https://craft.wiki/apps/loopcraft/install-update/).

## 2. Open a demo song

When LoopCraft opens, the **Welcome** window lists recent projects, starter templates and four built-in demo songs (every sound is synthesised by LoopCraft with no bundled samples):

- **First Light**: electronic at 126 BPM (`--demo`)

- **After Hours**: house at 124 BPM (`--demo after-hours`)

- **Rainy Window**: swung lo-fi beat at 86 BPM (`--demo rainy-window`)

- **Tide Pools**: ambient in 6/8 at 100 BPM (`--demo tide-pools`)

Click **First Light** in the Welcome window (or choose **File › Demo songs › First Light**) and press **Space** to play. Press **L** to switch the transport between **PAT** (the selected pattern on a loop) and **SONG** (the full playlist).

You can also open a demo directly from the command line:

```
loopcraft --demo
```

## 3. Program a first beat

1. Choose **File › New** (**Ctrl+N**, or **⌘N** on a Mac), or pick one of the six starters under **File › New from template**. A new empty project starts with four drum channels in the **Channel rack** (**F6**): Kick, Clap, Hat and Snare.

2. Click steps **1, 5, 9 and 13** on the **Kick** row and steps **5 and 13** on the **Clap** row. Right-click a step to turn it off.

3. Right-click the **Hat** channel name and choose **Fill each 2 steps**.

4. Press **Space** to hear the loop, and drag the tempo readout up or down to change BPM.

## 4. Write a melody in the Piano roll

1. Click **+** at the bottom of the Channel rack and add an instrument such as **Triple Osc** (pick a preset from the bar at the top of its window if you like).

2. Press **F7** to open the **Piano roll** for that channel.

3. Click in the grid to add notes, drag a note to move it, drag its right edge to resize it, or right-click to remove it. Drag the stems in the velocity lane underneath to shape dynamics.

## 5. Arrange and mix

1. Press **F4** to create a second pattern and add a variation.

2. Press **F5** to open the **Playlist**. Select a pattern in the list on the left and click in the grid to place clips across the timeline.

3. Press **L** so the transport reads **SONG**, then press **Space** to play the arrangement.

4. Press **F9** to open the **Mixer**. Select a track, click an empty effect slot on the right and add an effect such as **Reverb** or **Delay**.

Point at any control in the window to see what it does in the hint bar at the top left.

## 6. Save and export

- Press **Ctrl+S** (**⌘S** on a Mac) to save your project as a **.loopproj** file.

- Choose **File › Export** (**Ctrl+R**) to render your song or pattern to **WAV**, **FLAC**, **MP3**, **Ogg Vorbis**, per-track **stems** or **MIDI**, or render headlessly with `loopcraft-cli render`.

## Next steps

- [Workflows](https://craft.wiki/apps/loopcraft/workflows/): piano roll tools, automation, performance mode, built-in instruments and effects, `.loopscript` macros and connecting an AI assistant.

- [Troubleshooting](https://craft.wiki/apps/loopcraft/troubleshooting/): audio device setup, MIDI input, crash recovery and current development limitations.

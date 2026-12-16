# Geeper

[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE) [![shortform-qc on npm](https://img.shields.io/npm/v/shortform-qc?label=shortform-qc)](https://www.npmjs.com/package/shortform-qc) [![shortform-qc CI](https://github.com/saihdez/geeper/actions/workflows/shortform-qc.yml/badge.svg)](https://github.com/saihdez/geeper/actions/workflows/shortform-qc.yml)

**A local video studio: from a topic or a long recording to a finished, editable short video with
automated quality control. Runs on one consumer GPU, $0 a month, no cloud.**

[Español](README.md) · License: [Apache-2.0](LICENSE) · QC as a library: [`shortform-qc`](packages/shortform-qc)

Open-source video generators give you a one-shot result: if a subtitle is wrong or a scene is weak,
you start over. Geeper imports the result into an editable project file (`geeper.json`) so you can fix
it the way you'd fix a document, then re-render without touching the GPU. Nothing is exported until
it passes a quality gate. It is built for people who don't know video editing.

## What it does

1. **Factory:** a topic (or a batch, one per line) → [MoneyPrinterTurbo](https://github.com/harry0703/MoneyPrinterTurbo)
   writes the script, voice and images on the GPU → Geeper imports it, compiles it to
   [HyperFrames](https://github.com/heygen-com/hyperframes) with the channel's template → render → QC.
2. **Clips from long material:** VODs and recordings → scored moments with hooks → vertical clips with
   face tracking (YuNet) and subtitles.
3. **Edit without the GPU:** fix subtitles, change what's shown without changing what's heard, remove
   or reorder scenes, drop in your own clip, switch template or aspect ratio (9:16, 16:9, 1:1).
4. **Edit by text:** cut words from what's heard (their audio and time go too), shorten long silences,
   remove filler words. Words with doubtful timing are flagged.
5. **Effects and layers:** transitions, camera moves, speed and color per scene; on-screen text;
   image/SVG/video overlays; sound effects at their second; music aligned so cuts land on the beat.
6. **Voices and languages:** regenerate a scene's voice (Kokoro, CPU), design a new voice from a
   description (VoxCPM2), translate to another language with a local LLM, generate sound effects
   from text (MOSS-SoundEffect).
7. **Avatars and presenters:** create a realistic or animated character from a description or a photo
   (with consent), pick one of several options and touch it up with a sentence ("give them glasses").
   Put it on screen as a presenter commenting over the whole video, as the protagonist of every scene,
   or swap the person in a scene for one of your avatars (Wan2GP).
8. **Animate scenes:** turn a scene's image into a short moving video (Wan2GP), or give a photo real depth
   and a camera move in Blender ("3D camera"). 3D scenes (titles, logos, products on a pedestal,
   moving backgrounds) are made with Blender, installed with one click.
9. **Assistant:** a panel in every project that lists what would improve the video, from what blocks the
   download to nice-to-have ideas, with a "Do it" button when it is a plain edit (saved as a new version).
   A floating chat understands things like "remove the silences" or "what is missing?" without any AI,
   and only asks the local model if you press "Ask the AI".
10. **Deliver:** H.264 render, `.srt` and an optional archive master, only if QC passes.

Every save of `geeper.json` is a version you can go back to.

## Quality gate

Every render is measured with ffmpeg before it can be downloaded:

- −14 LUFS integrated, true peak ≤ −1 dBTP (with a limiter retry when AAC pushes it over)
- Rec.709, limited range; exact duration, fps, resolution and frame count; no freezes
- Subtitles ≤ 42 chars/line, ≤ 2 lines, ≤ 17 chars/s; text inside each target platform's safe zone
- Commercial licenses for every asset when the project is commercial
- Voice-timing confidence, cuts on the beat (warnings), and a contact sheet per render

The same checks are published as a standalone package, [`shortform-qc`](packages/shortform-qc), with a
CLI you can run on any video.

## Requirements

Geeper currently targets one setup. The interface is available in Spanish and English (Settings →
Language; Spanish is the default and the base for new text). The `docs/` folder is in Spanish:

- Linux or WSL2 (a Windows desktop build exists, see `docs/ESCRITORIO.md`)
- Node 24, pnpm 10, Python 3, Docker (for MoneyPrinterTurbo)
- ffmpeg (NVENC build recommended)
- An NVIDIA GPU for generation (16 GB VRAM tested). Editing, re-rendering and QC run on the CPU.

A desktop app (Windows and macOS) is built from the same code with Electron; see `docs/ESCRITORIO.md`.

All AI models run locally. [MODELOS.md](MODELOS.md) lists each one, its license and whether it allows
commercial use.

## Getting started

```bash
pnpm install
pnpm run setup     # Prisma client, local SQLite in ~/geeper-data, templates
pnpm run doctor    # read-only: says what's missing and how to fix it
pnpm run dev:up    # web on http://localhost:3300 + worker
```

GPU jobs go through a single queue with a lock, one at a time, so a consumer machine isn't
overloaded. Per-project data lives outside the repo, in `~/geeper-data/<project>/` (`geeper.json`,
`assets/`, `renders/` with each render's `.qc.json` and contact sheet, `logs/`, and the compiled
HyperFrames project in `build/`).

## The screens

| Screen | What you do there |
|---|---|
| **Projects** | Your videos, with status, progress and the last render |
| **New** | Start from a topic (or a batch), from a web page (Geeper browses it and narrates it), from a folder, or from a long recording (Clips) |
| **Project** | Live preview, QC, scenes with their text and timing, history of versions, project jobs, cover design for YouTube |
| **Avatars** | Characters, presenters and the protagonist of a video |
| **Workflows** | Official ComfyUI recipes (images, video, music, voices, 3D) without touching nodes; paid ones are locked, community code asks for your permission |
| **3D scenes** | Blender templates you pick by watching them move |
| **Jobs** | Live progress, log, retry or cancel |
| **Ads** | Campaigns with a brief, concepts (each makes its video from the exact script), pass/fail review and A/B test design. Geeper never touches your ad accounts |
| **Templates** | Channel look: brand, logo, colors, font, ending, music, color grade and cover design |
| **Media** | The Craft apps (PhotoCraft, FilmCraft, VectorCraft, EffectCraft…) in their official web version |
| **System** | The doctor's diagnosis, installs with one click and a daily check for news in the repos Geeper came from |

Press Ctrl+K (or ⌘K) anywhere and type what you want to do ("remove silences", "16:9", "render").

## What Geeper sends ("Tell us")

Geeper only sends something when you ask it to: when you press "Tell us", "Report this problem to
Geeper", a thumbs up or down at the end of a video, or "I want this too". What leaves is your text
(with paths, emails, phone numbers and keys removed), the version, the system, the screen you were on,
your graphics card model and, for a failure, the step that failed. Never your videos, projects, their
names or your accounts. "See what is sent", in the same box, shows exactly what goes out. It lands in a
private inbox and nothing is published without review. To turn it off completely: `GEEPER_BUZON=0`.
Details in `docs/OPINIONES.md` (Spanish).

## How it is built

- Next.js 16 (App Router), strict TypeScript, Prisma 7 on SQLite.
- A SQLite **job queue** with leases: one worker with one executor per engine (`mpt`, `voz`, `render`).
  Every step computes an `input_hash` and leaves a manifest, so a relaunched job skips what already
  finished. On start it detects machine restarts and marks what was running as "interrupted"; GPU jobs
  are never retried on their own.
- **`geeper.json`** (Zod schema, `src/lib/esquema.ts`) is the source of truth: tracks, ranged clips and
  OpenTimelineIO-style markers. HyperFrames is only a compile target.
- Everything that uses the GPU goes through one lock (`gpu-lock`).
- The interface language comes from a cookie (and the desktop app's settings); messages live in
  `mensajes/` (`es.json` + one file per area, `en` the same) and `src/i18n/`. Texts the server writes
  into the database in Spanish are recognized and shown in the chosen language (`src/lib/frases-servidor.ts`).

## Known limitations

- **Readability:** with the voice at 0.85, 3 of 4 test shorts pass the 17 characters/second rule.
- **Music:** MoneyPrinterTurbo's bundled songs have an unknown license, and QC warns about it. Put a
  folder of clearly licensed music in the template.
- Chrome renders in software under WSL (HyperFrames can't see the GPU from Linux); NVENC is still used.
- The "Live" preview is the uncompiled composition; QC and downloads always come from the render.
- A corrected subtitle is lost if you later regenerate the voice with different words.
- The worker doesn't hot-reload: restart `dev:up` after changing code.

## Measured times (RTX 5080, 45-57 s shorts)

| Step | Time |
|---|---|
| Import a MoneyPrinterTurbo short (copy + whisper `medium` on CPU + scenes) | 30 s |
| Regenerate the script's voice (Kokoro, CPU) | 10 s |
| Re-align subtitles (whisper `medium`, CPU) | 30 s |
| Full render with QC | 55-71 s |
| Re-edit (2 subtitles, remove a scene, switch to 16:9) and render, no GPU needed | 58 s |
| Re-render a version with no image or sound changes | 6 s |

## Development

```bash
pnpm run typecheck && pnpm run lint && pnpm test
pnpm tsx scripts/ui/capturas.ts /tmp/screens [projectId]   # UI at 1440 px and on a phone, no errors
```

To try things without touching `~/geeper-data`, point to another folder and database:

```bash
GEEPER_DATA=/tmp/geeper-test GEEPER_DB=/tmp/geeper-test/geeper.db pnpm exec prisma db push
GEEPER_DATA=/tmp/geeper-test GEEPER_DB=/tmp/geeper-test/geeper.db pnpm tsx prisma/seed.ts
```

To work on the shell commands behind the UI (import a MoneyPrinterTurbo task, propose edits to a
project, queue a render, check subtitles, ask the assistant for recommendations) see
`.claude/skills/geeper/SKILL.md` and the `scripts/` folder.

## Project layout

| Path | What |
|---|---|
| `src/app` | Next.js UI and API routes |
| `src/lib` | Core: schema, compiler to HyperFrames, QC, voice, subtitles, importers |
| `worker/` | Job queue and GPU lock |
| `py/` | Python helpers (face tracking, reframing, alignment, voices) |
| `mensajes/`, `src/i18n/` | Interface texts in Spanish and English |
| `escritorio/` | The Electron desktop app |
| `packages/shortform-qc` | The QC gate as an npm package |
| `docs/` | Product, decisions and design notes (Spanish) |

## Contributing

Issues and pull requests are welcome, in English or Spanish. See [CONTRIBUTING.md](CONTRIBUTING.md).
Security issues: [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE). Code adapted from other projects is credited in [NOTICE](NOTICE). Models and
external tools keep their own licenses ([MODELOS.md](MODELOS.md)).

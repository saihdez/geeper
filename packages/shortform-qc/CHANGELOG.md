# Changelog

## Unreleased

- Delivery profiles: `--profile social|broadcast|podcast|hdr-pq|hdr-hlg` (EBU R128 −23 LUFS, podcast
  −16 LUFS, BT.2020 PQ/HLG 10-bit). `profile` and `color` in the library; `PROFILES` exported (#8).
- GitHub Action in `packages/shortform-qc/action`: installs ffmpeg, writes the job summary, fails the
  job on FAIL rules (#7).
- Safe zones for Snapchat Spotlight and Pinterest (#5).
- `--junit` and `--markdown` reports (#6); `--json` with `--markdown` is a usage error.
- Subtitle character counts ignore WebVTT/SRT formatting tags (#4).

## 0.1.1 — 2026-11-25

- `bin` path without `./`, so npm no longer rewrites it on publish.
- README: npm, CI and license badges.
- Published from GitHub Actions with npm trusted publishing (provenance).

## 0.1.0 — 2026-11-25

First release: loudness, true peak, Rec.709, resolution, frame rate, duration and A/V sync, frame
count, duplicates and freezes, subtitle readability, platform safe zones and license checks, as a
library and a CLI.

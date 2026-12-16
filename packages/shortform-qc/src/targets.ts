import type { ColorTarget, Profile, ProfileName, Targets } from "./types.js";

/**
 * Defaults for short-form delivery: −14 LUFS / −1 dBTP (what YouTube, TikTok and Instagram normalize
 * to), and the common broadcast caption limits of 42 characters per line, 2 lines, 17 characters/s.
 */
export const DEFAULT_TARGETS: Targets = {
  lufs: -14,
  lufsTolerance: 1,
  maxTruePeak: -1,
  maxCharsPerLine: 42,
  maxLines: 2,
  maxCps: 17,
  maxFreeze: 1,
  maxDuplicates: 0.1,
  frameTolerance: 2,
  avSyncTolerance: 0.15,
};

const REC709: ColorTarget = {
  name: "Rec.709, limited range",
  colorSpace: ["bt709"],
  colorTransfer: ["bt709"],
  colorPrimaries: ["bt709"],
  colorRange: ["tv"],
  pixFmt: ["yuv420p"],
  fix: "-colorspace bt709 -color_trc bt709 -color_primaries bt709 -color_range tv",
};

/** BT.2020 primaries and matrix, 10-bit, with the PQ or HLG transfer. */
function hdr(name: string, transfer: string): ColorTarget {
  return {
    name,
    colorSpace: ["bt2020nc"],
    colorTransfer: [transfer],
    colorPrimaries: ["bt2020"],
    colorRange: ["tv"],
    pixFmt: ["yuv420p10le", "p010le"],
    fix: `-colorspace bt2020nc -color_trc ${transfer} -color_primaries bt2020 -color_range tv -pix_fmt yuv420p10le`,
  };
}

/**
 * Named delivery profiles. `social` is the default. Broadcast follows EBU R128 (−23 LUFS ± 0.5 LU,
 * ≤ −1 dBTP; https://tech.ebu.ch/docs/r/r128.pdf). Podcast video uses −16 LUFS, the level Apple
 * recommends for podcasts. The HDR profiles keep the social loudness and swap the color check for
 * BT.2020 with PQ (SMPTE ST 2084) or HLG (ARIB STD-B67), 10-bit.
 */
export const PROFILES: Record<ProfileName, Profile> = {
  social: { targets: {}, color: REC709 },
  broadcast: { targets: { lufs: -23, lufsTolerance: 0.5, maxTruePeak: -1 }, color: REC709 },
  podcast: { targets: { lufs: -16, lufsTolerance: 1, maxTruePeak: -1 }, color: REC709 },
  "hdr-pq": { targets: {}, color: hdr("HDR10: BT.2020, PQ, 10-bit", "smpte2084") },
  "hdr-hlg": { targets: {}, color: hdr("HLG: BT.2020, HLG, 10-bit", "arib-std-b67") },
};

export const PROFILE_NAMES = Object.keys(PROFILES) as ProfileName[];

/** Default targets, then the profile's, then the caller's overrides. */
export function resolveTargets(t?: Partial<Targets>, profile: ProfileName = "social"): Targets {
  return { ...DEFAULT_TARGETS, ...PROFILES[profile].targets, ...t };
}

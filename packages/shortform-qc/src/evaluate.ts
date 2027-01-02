import { commercialUse } from "./licenses.js";
import { CANVAS, inside, safeZone } from "./safe-zones.js";
import { describeProblem, reviewCues } from "./subtitles.js";
import { PROFILES, resolveTargets } from "./targets.js";
import type { ColorTarget, Expectations, Measurements, Report, Rule } from "./types.js";

/** "30/1" or "30000/1001" → frames per second. */
export function parseRate(rate: string): number {
  const [n, d] = rate.split("/").map(Number);
  return d ? n! / d : Number(n);
}

type Ctx = { t: ReturnType<typeof resolveTargets>; ct: ColorTarget; fps: number; exp: Expectations; m: Measurements };
type Video = NonNullable<Measurements["video"]>;

function loudnessRules({ m, t }: Ctx): Rule[] {
  if (!m.loudness) return [];
  const { integrated, truePeak } = m.loudness;
  return [
    {
      id: "loudness", name: "Integrated loudness", ok: Math.abs(integrated - t.lufs) <= t.lufsTolerance,
      measured: integrated, target: `${t.lufs} ± ${t.lufsTolerance} LUFS`,
    },
    { id: "true-peak", name: "True peak", ok: truePeak <= t.maxTruePeak, measured: truePeak, target: `≤ ${t.maxTruePeak} dBTP` },
  ];
}

function colorRule({ ct }: Ctx, v: Video): Rule {
  const color = { colorSpace: v.colorSpace, colorTransfer: v.colorTransfer, colorPrimaries: v.colorPrimaries, colorRange: v.colorRange, pixFmt: v.pixFmt };
  const has = (accepted: readonly string[], value?: string) => value !== undefined && accepted.includes(value);
  return {
    id: "color", name: ct.name,
    ok: has(ct.colorSpace, v.colorSpace) && has(ct.colorTransfer, v.colorTransfer) && has(ct.colorPrimaries, v.colorPrimaries)
      && has(ct.colorRange, v.colorRange) && has(ct.pixFmt, v.pixFmt),
    measured: color,
    target: `${[ct.colorSpace, ct.colorTransfer, ct.colorPrimaries].map((a) => a.join("|")).join(" / ")}, ${ct.colorRange.join("|")}, ${ct.pixFmt.join("|")}`,
    detail: v.colorSpace ? undefined : `No color tags: players will guess. Encode with ${ct.fix}.`,
  };
}

function resolutionRules({ exp }: Ctx, v: Video): Rule[] {
  const w = exp.width ?? (exp.format && CANVAS[exp.format].width);
  const h = exp.height ?? (exp.format && CANVAS[exp.format].height);
  if (!w || !h) return [];
  return [{ id: "resolution", name: "Resolution", ok: v.width === w && v.height === h, measured: `${v.width}x${v.height}`, target: `${w}x${h}` }];
}

function durationRules({ m, t, fps, exp }: Ctx, v: Video): Rule[] {
  if (exp.duration === undefined) return [];
  const audio = m.audioDuration ?? v.duration;
  const rules: Rule[] = [{
    id: "duration", name: "Duration (video and audio)",
    ok: Math.abs(v.duration - exp.duration) <= 2 / fps + 0.05 && Math.abs(audio - v.duration) <= t.avSyncTolerance,
    measured: { video: Number(v.duration.toFixed(3)), audio: Number(audio.toFixed(3)) },
    target: `${exp.duration.toFixed(3)} s; audio within ${t.avSyncTolerance} s of video`,
  }];
  if (m.frameCount !== undefined) {
    const expected = Math.round(exp.duration * fps);
    rules.push({
      id: "frames", name: "Frame count (dropped or extra)", ok: Math.abs(m.frameCount - expected) <= t.frameTolerance,
      measured: m.frameCount, target: `${expected} ± ${t.frameTolerance}`,
    });
  }
  return rules;
}

function videoRules(c: Ctx): Rule[] {
  const v = c.m.video;
  if (!v) return [];
  const rules: Rule[] = [];
  if (c.exp.requireRec709 !== false) rules.push(colorRule(c, v));
  rules.push(...resolutionRules(c, v));
  const rate = parseRate(v.frameRate);
  rules.push({ id: "fps", name: "Frame rate", ok: Math.abs(rate - c.fps) < 0.01, measured: v.frameRate, target: `${c.fps} fps` });
  rules.push(...durationRules(c, v));
  return rules;
}

function duplicateRules({ m, t, exp }: Ctx): Rule[] {
  if (m.duplicateRatio === undefined && !m.freezes) return [];
  const fromSource = exp.expectedDuplicates ?? 0;
  const cap = Math.min(1, t.maxDuplicates + fromSource);
  const ratio = m.duplicateRatio ?? 0;
  const freezes = (m.freezes ?? []).filter((f) => f.duration >= t.maxFreeze);
  return [{
    id: "duplicates", name: "Duplicated frames and freezes", ok: ratio <= cap && freezes.length === 0,
    measured: { ratio: Number(ratio.toFixed(3)), freezes, ...(fromSource ? { fromSource } : {}) },
    target: `≤ ${Math.round(cap * 100)} % duplicated, no freeze ≥ ${t.maxFreeze} s`,
  }];
}

function subtitleRules({ t, exp }: Ctx): Rule[] {
  if (!exp.subtitles?.length) return [];
  const r = reviewCues(exp.subtitles, t);
  const warnOnly = exp.subtitleSpeedWarnOnly === true;
  const failing = r.problems.filter((p) => p.shape || (p.speed && !warnOnly));
  const rules: Rule[] = [{
    id: "subtitles", name: warnOnly ? "Readable subtitles (shape)" : "Readable subtitles",
    ok: failing.length === 0,
    measured: { worstCharsPerLine: r.worstLine, worstLines: r.worstLines, worstCps: r.worstCps, cues: r.cues },
    target: `≤ ${t.maxCharsPerLine} chars/line, ≤ ${t.maxLines} lines${warnOnly ? "" : `, ≤ ${t.maxCps} chars/s`}`,
    detail: failing.slice(0, 12).map(describeProblem).join("\n") || undefined,
  }];
  if (warnOnly) {
    const fast = r.problems.filter((p) => p.speed && !p.shape);
    rules.push({
      id: "subtitle-speed", name: "Subtitle reading speed", ok: fast.length === 0, warning: true,
      measured: { worstCps: r.worstCps }, target: `≤ ${t.maxCps} chars/s`,
      detail: fast.slice(0, 12).map(describeProblem).join("\n") || undefined,
    });
  }
  return rules;
}

function safeZoneRules({ exp }: Ctx): Rule[] {
  if (!exp.boxes?.length || !exp.format) return [];
  const zone = safeZone(exp.format, exp.platforms);
  const out = exp.boxes.filter((b) => !inside(b, zone));
  return [{
    id: "safe-zone", name: "Text and logos inside the safe zone", ok: out.length === 0,
    measured: exp.boxes.map((b) => ({ name: b.name, inside: inside(b, zone) })),
    target: `x ${zone.x}–${zone.x + zone.w}, y ${zone.y}–${zone.y + zone.h} px`,
    detail: out.map((b) => b.name).join(", ") || undefined,
  }];
}

function licenseRules({ exp }: Ctx): Rule[] {
  if (!exp.assets?.length) return [];
  const classified = exp.assets.map((a) => ({ ...a, commercial: commercialUse(a.license) }));
  const bad = classified.filter((a) => a.commercial !== "yes");
  return [{
    id: "licenses", name: exp.commercial ? "Asset licenses (commercial use)" : "Asset licenses",
    ok: bad.length === 0, warning: !exp.commercial, measured: classified,
    target: "every asset allows commercial use",
    detail: bad.map((a) => `${a.name}: ${a.license} (${a.commercial === "no" ? "non-commercial" : "unconfirmed"})`).join("\n") || undefined,
  }];
}

/**
 * Turns measurements into pass/fail rules. Pure: no ffmpeg, no file system. A rule whose inputs are
 * missing (no expected duration, no subtitles, ...) is left out rather than guessed.
 */
export function evaluate(m: Measurements, exp: Expectations = {}, file = ""): Report {
  const c: Ctx = {
    t: resolveTargets(exp.targets, exp.profile),
    ct: exp.color ?? PROFILES[exp.profile ?? "social"].color,
    fps: exp.fps ?? 30,
    exp, m,
  };
  const rules: Rule[] = [
    ...loudnessRules(c), ...videoRules(c), ...duplicateRules(c), ...subtitleRules(c), ...safeZoneRules(c), ...licenseRules(c),
  ];
  return { passed: rules.every((r) => r.ok || r.warning), file, measuredAt: new Date().toISOString(), rules };
}

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-ytdlp-"));
const f = (n: string) => path.join(dir, n);
process.env.GEEPER_DATA = dir;
process.env.GEEPER_UV = f("uv");
process.env.GEEPER_PYTHON_CLIPS = f("python");
const { actualizarYtdlp, CADA_SEMANA, esFalloDeVersion, TRAS_FALLO } = await import("@/lib/ytdlp-al-dia");
const { ytdlp } = await import("@/lib/fuentes");

/** «python» que dice la versión de un archivo (y falla si dice «rota») y «uv» que la cambia por la de otro. */
const guion = (n: string, cuerpo: string) => fs.writeFileSync(f(n), `#!/bin/sh\n${cuerpo}\n`, { mode: 0o755 });
const version = () => fs.readFileSync(f("version"), "utf8").trim();

describe.skipIf(process.platform === "win32")("yt-dlp al día", () => {
  beforeEach(() => {
    for (const n of ["ytdlp.json", "llamadas"]) fs.rmSync(f(n), { force: true });
    fs.writeFileSync(f("version"), "2026.10.26");
    fs.writeFileSync(f("nueva"), "2026.12.12");
    guion("python", `v=$(cat ${f("version")}); [ "$v" = rota ] && exit 1
case "$*" in *__version__*) echo $v;; *) [ "$v" = 2026.10.26 ] && { echo 'ERROR: HTTP Error 403: Forbidden' >&2; exit 1; }; echo bien;; esac`);
    guion("uv", `echo "$*" >> ${f("llamadas")}
case "$*" in *==*) echo "$*" | sed 's/.*==//' > ${f("version")};; *) cat ${f("nueva")} > ${f("version")};; esac`);
  });
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

  it("sólo reacciona a los fallos que arregla una versión nueva", () => {
    expect(esFalloDeVersion("ERROR: Unable to extract secondary user ID")).toBe(true);
    expect(esFalloDeVersion("ERROR: HTTP Error 403: Forbidden")).toBe(true);
    expect(esFalloDeVersion("ERROR: Private video")).toBe(false);
    expect(esFalloDeVersion("Temporary failure in name resolution")).toBe(false);
  });

  it("actualiza y no vuelve a preguntar hasta que toque", async () => {
    expect(await actualizarYtdlp(f("python"), CADA_SEMANA)).toBe("2026.12.12");
    expect(await actualizarYtdlp(f("python"), TRAS_FALLO)).toBeNull();
    expect(fs.readFileSync(f("llamadas"), "utf8").trim().split("\n")).toHaveLength(1);
  });

  it("si la nueva no arranca, vuelve la anterior", async () => {
    fs.writeFileSync(f("nueva"), "rota");
    expect(await actualizarYtdlp(f("python"), CADA_SEMANA)).toBeNull();
    expect(version()).toBe("2026.10.26");
  });

  it("un enlace que falla por la versión se abre solo tras actualizar", async () => {
    expect((await ytdlp(["-J", "https://x"])).stdout.trim()).toBe("bien");
    expect(version()).toBe("2026.12.12");
  });
});

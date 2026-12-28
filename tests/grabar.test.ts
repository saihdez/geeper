import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { existsSync } from "node:fs";
import { expect, it } from "vitest";
import { nombreGrabacion, reloj } from "@/components/grabador";
import { ordenNavegador } from "@/lib/abrir-navegador";
import { anotarDuracion } from "@/lib/grabacion-pantalla";
import { ffmpeg, probar } from "@/lib/media";
import { FFMPEG } from "@/lib/rutas";
import { SOLO_PC } from "@/lib/solo-pc";

it("nombra la grabación con su fecha y su tipo, sin signos que Windows no acepta", () => {
  const d = new Date(2026, 11, 7, 9, 5);
  expect(nombreGrabacion("Pantalla", "video/webm", d)).toBe("Pantalla 2026-12-07 09.05.webm");
  expect(nombreGrabacion("Screen", "video/mp4", d)).toBe("Screen 2026-12-07 09.05.mp4");
  expect([reloj(0), reloj(65_400), reloj(3_600_000)]).toEqual(["0:00", "1:05", "60:00"]);
});

it("abre el navegador de cada sistema, y sólo desde la PC", () => {
  const url = "http://localhost:3300/grabar";
  expect(ordenNavegador("wsl", url)).toEqual(["explorer.exe", [url]]);
  expect(ordenNavegador("mac", url)).toEqual(["open", [url]]);
  expect(ordenNavegador("linux", url)).toEqual(["xdg-open", [url]]);
  expect(SOLO_PC).toContain("/api/sistema/navegador");
});

it.skipIf(!existsSync(FFMPEG))("una grabación del navegador, sin duración, queda con la suya y el mismo contenido", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-grabar-"));
  try {
    const ruta = path.join(dir, "Pantalla.webm");
    // `-live 1` escribe como el navegador: sin anotar cuánto dura.
    await ffmpeg(["-v", "error", "-f", "lavfi", "-i", "testsrc=s=160x90:r=10:d=1", "-f", "lavfi", "-i", "sine=d=1", "-c:v", "libvpx", "-c:a", "libopus", "-live", "1", ruta]);
    expect((await probar(ruta)).duracion).not.toBeGreaterThan(0);
    await anotarDuracion(ruta);
    const lista = await probar(ruta);
    expect(lista.duracion).toBeCloseTo(1, 0);
    expect([lista.video?.codec_name, lista.audio?.codec_name]).toEqual(["vp8", "opus"]);
    const antes = await fs.readFile(ruta);
    await anotarDuracion(ruta);
    expect((await fs.readFile(ruta)).equals(antes)).toBe(true);
    expect(await fs.readdir(dir)).toEqual(["Pantalla.webm"]);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

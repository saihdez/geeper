import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

// Antes de importar rutas.ts: Wan2GP falso (node hace de «python») y un candado de GPU propio.
vi.hoisted(() => {
  const tmp = `${process.env.TMPDIR || process.env.TEMP || "/tmp"}/geeper-musica-ia-${process.pid}`;
  process.env.GEEPER_WAN2GP = `${process.cwd()}/tests/fixtures-wan2gp`;
  process.env.GEEPER_WAN2GP_PYTHON = process.execPath;
  process.env.GEEPER_HERRAMIENTAS = `${tmp}/sin-gpu-solo`;
  process.env.GEEPER_DATA = `${tmp}/datos`;
  process.env.GEEPER_GPU_LOCK_PROPIO = "1";
  process.env.GPU_LOCK = `${tmp}.lock`;
});

import { ANIMOS } from "@/lib/animos-musica";
import { usoComercial } from "@/lib/licencias";
import { duracionEscenas } from "@/lib/linea";
import {
  ajustesMusica, argsRecorte, crearMusica, ESTILOS_MUSICA, LICENCIA_MUSICA_IA, MAX_SEGUNDOS_MUSICA, musicaIaActual, PedidoMusica, probarMusica,
  segundosAPedir, segundosDeMusica,
} from "@/servicios/musica-ia";
import { proyectoDePrueba } from "./fixtures";

describe("música a la medida (ACE-Step)", () => {
  it("hay un estilo por cada ánimo de la biblioteca", () => {
    expect(Object.keys(ESTILOS_MUSICA).sort()).toEqual(Object.keys(ANIMOS).sort());
  });

  it("pide un tercio más (el desvanecido cae antes), con un mínimo y un tope", () => {
    expect(segundosAPedir(30)).toBe(40);
    expect(segundosAPedir(5)).toBe(15);
    expect(segundosAPedir(600)).toBe(MAX_SEGUNDOS_MUSICA);
  });

  it("instrumental: la letra es [Instrumental] y el estilo va en alt_prompt", () => {
    const a = ajustesMusica({ estilo: ESTILOS_MUSICA.lofi!, segundosVideo: 45, semilla: 9 });
    expect(a).toMatchObject({ model_type: "ace_step_v1_5", prompt: "[Instrumental]", duration_seconds: 60, seed: 9 });
    expect(a.alt_prompt).toMatch(/^instrumental, no vocals, lofi hip hop/);
  });

  it("dura lo que las escenas más la tarjeta final", () => {
    const p = proyectoDePrueba();
    expect(segundosDeMusica(p)).toBe(Math.ceil(duracionEscenas(p) + 4));
  });

  it("recorta con un fundido de 2 s al final", () => {
    expect(argsRecorte("a.wav", "b.wav", 30)).toEqual(expect.arrayContaining(["-t", "30", "-af", "afade=t=out:st=28:d=2"]));
  });

  it("valida el pedido", () => {
    expect(PedidoMusica.safeParse({ animo: "calm" }).success).toBe(true);
    expect(PedidoMusica.safeParse({ animo: "inventado" }).success).toBe(false);
    expect(PedidoMusica.safeParse({ animo: "calm", descripcion: "x".repeat(301) }).success).toBe(false);
  });

  it("su licencia permite fines comerciales", () => {
    expect(usoComercial(LICENCIA_MUSICA_IA)).toBe("si");
  });

  it("--dry-run valida sin generar", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-musica-prueba-"));
    expect((await probarMusica(dir)).ok).toBe(true);
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("crea la canción con el Wan2GP falso, la recorta al video y la pone como música", async () => {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-musica-crear-"));
    const p = proyectoDePrueba();
    const log: string[] = [];
    const r = await crearMusica({ dir, log: (l) => log.push(l) }, p, { animo: "calm", semilla: 42 });
    const ruta = path.join(dir, "assets", "musica-ia-42.wav");
    expect(existsSync(ruta)).toBe(true);
    expect(r.p.assets.musica?.licencia).toBe(LICENCIA_MUSICA_IA);
    expect(r.p.assets.musica?.duracion).toBeCloseTo(segundosDeMusica(p), 0);
    expect(r.p.pistas.find((x) => x.id === "musica")!.clips).toHaveLength(1);
    expect(musicaIaActual(r.p)).toEqual({ nombre: "Tranquila, creada para este video", animo: "calm" });
    expect(log.join("\n")).toMatch(/ace_step_v1_5, \d+ s pedidos/);
    await fs.rm(dir, { recursive: true, force: true });
  });
});

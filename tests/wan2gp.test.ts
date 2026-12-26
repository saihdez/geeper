import { existsSync } from "node:fs";
import { aceleradorDe, LIGHTNING_I2V } from "@/lib/lightning";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Antes de importar rutas.ts: candado de GPU propio en una carpeta temporal (no el gpu-lock del estudio).
// Y un gpu-solo falso: corre el comando y, al salir (también por SIGTERM), deja «restaurado».
const HERRAMIENTAS = vi.hoisted(() => {
  const fs = process.getBuiltinModule("node:fs");
  // El PID no basta: en esta máquina se reutiliza entre pasadas y el candado de una pasada muerta
  // aparecía vacío en la siguiente. Un sufijo aleatorio deja cada pasada con su nombre.
  const tmp = `${process.env.TMPDIR || process.env.TEMP || "/tmp"}/geeper-wan2gp-prueba-${process.pid}-${Date.now().toString(36)}${Math.floor(Math.random() * 46656).toString(36)}`;
  fs.mkdirSync(`${tmp}/bin`, { recursive: true });
  fs.writeFileSync(`${tmp}/bin/gpu-solo`, `#!/usr/bin/env bash\ntrap 'echo ok > "${tmp}/restaurado"' EXIT\ntrap 'exit 130' INT TERM\nif [ -n "\${ESPERA_FALSA:-}" ]; then echo "gpu-lock: GPU ocupada por: pid 9 desde 2026-12-24 10:00:00: bash -c echo LISTO; read -r _ geeper:mpt un-video. Esperando..." >&2; sleep "$ESPERA_FALSA"; echo "gpu-solo: pausados: ninguno" >&2; fi\n"$@"\n`, { mode: 0o755 });
  process.env.GEEPER_HERRAMIENTAS = tmp;
  // Las notas de procesos largos (procesos-largos.ts) van a una carpeta de datos temporal.
  process.env.GEEPER_DATA = `${tmp}/datos`;
  process.env.GEEPER_GPU_LOCK_PROPIO = "1";
  process.env.GPU_LOCK = `${tmp}.lock`;
  return tmp;
});

import { comandosWan2gp, FECHA_CORTE, INDICE_TORCH } from "@/lib/instalar-wan2gp";
import { planearPlano, velocidadParaLlenar } from "@/servicios/plano";
import { camaraDe, CAMARAS, LENTES, MOVIMIENTOS, NOMBRES, promptConCamara } from "@/lib/prompt-camara";
import {
  ajustesPostproceso, ajustesWan2gp, conValoresDelModelo, correrPostproceso, crearLectorAvance, cuadrosPara, estadoModelos, rutaPeso, faltaEnInstalacion, generarPlano, instalacionWan2gp, Wan2gpColgado,
  type InstalacionWan2gp, MODELO_POR_DEFECTO, MODELOS_PLANO, modeloPlano, probarWan2gp, ramFijable, resumirCorrida, rutaGuardada, FUERZA_ROSTRO, type Avance,
} from "@/lib/wan2gp";
import { conEspera, etapaDePlano } from "../worker/ejecutores";
import { nombreDueno, tomarGpu } from "@/lib/gpu";
import { etapaSimple, explicarError } from "@/lib/textos";
import { proyectoDePrueba } from "./fixtures";

const FALSO = path.join(__dirname, "fixtures-wan2gp");
const falso = () => instalacionWan2gp(FALSO, process.execPath);
const tmp = (p: string) => fs.mkdtemp(path.join(os.tmpdir(), p));
const vivo = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("ajustes de Wan2GP", () => {
  it("cuadros: múltiplo del bloque + 1, con tope en el máximo del modelo", () => {
    const ti2v = modeloPlano("ti2v");
    expect(cuadrosPara(ti2v, 3)).toBe(73); // 72 cuadros a 24 fps
    expect(cuadrosPara(ti2v, 30)).toBe(121); // 5 s
    expect(cuadrosPara(ti2v, 0)).toBe(5);
    expect(cuadrosPara(modeloPlano("ltx2"), 0.1)).toBe(9);
    expect((cuadrosPara(modeloPlano("i2v"), 2) - 1) % 4).toBe(0);
  });

  it("con imagen manda image_prompt_type S (si no, wgp.py la descarta); resolución según el formato", () => {
    const a = ajustesWan2gp(modeloPlano("ti2v"), { prompt: " olas ", formato: "9:16", segundos: 2, imagen: "/p/assets/img.png", semilla: 7 });
    expect(a).toEqual({ model_type: "ti2v_2_2", prompt: "olas", resolution: "704x1280", video_length: 49, seed: 7, image_prompt_type: "S", image_start: "/p/assets/img.png" });
    const t = ajustesWan2gp(modeloPlano("ti2v"), { prompt: "olas", formato: "16:9", segundos: 2, pasos: 20, negativo: "texto" });
    expect(t.image_prompt_type).toBeUndefined();
    expect(t).toMatchObject({ resolution: "1280x704", num_inference_steps: 20, negative_prompt: "texto" });
    expect(Number(t.seed)).toBeGreaterThanOrEqual(0);
  });

  it("I2V sin imagen no se puede pedir; un modelo desconocido dice cuáles hay", () => {
    expect(() => ajustesWan2gp(modeloPlano("i2v"), { prompt: "x", formato: "1:1", segundos: 2 })).toThrow(/imagen de inicio/);
    expect(() => modeloPlano("sora")).toThrow(/rapido, i2v, ti2v, ltx2, magi2/);
  });
});

describe("catálogo y valores del modelo", () => {
  it("por defecto, el rápido; a la vista sólo rápido y calidad, ambos con licencia comercial", () => {
    expect(MODELO_POR_DEFECTO).toBe("rapido");
    expect(MODELOS_PLANO.filter((m) => m.simple).map((m) => m.id)).toEqual(["rapido", "ti2v"]);
    for (const m of MODELOS_PLANO.filter((x) => x.simple)) expect(m.licencia).toMatch(/^Apache-2\.0/);
    expect(modeloPlano("ltx2").licencia).toMatch(/^uso personal/);
  });

  it("los valores de defaults/<modelo>.json van debajo de lo pedido (sin «model» ni su prompt de ejemplo)", async () => {
    const dir = await tmp("wan2gp-def-");
    await fs.mkdir(path.join(dir, "defaults"));
    await fs.writeFile(path.join(dir, "defaults", "ti2v_2_2_fastwan.json"), JSON.stringify({ model: { name: "x" }, prompt: "clown", num_inference_steps: 3, guidance_scale: 1, flow_shift: 3, video_length: 121 }));
    const a = ajustesWan2gp(modeloPlano("rapido"), { prompt: "olas", formato: "9:16", segundos: 2, semilla: 1 });
    expect(conValoresDelModelo(dir, a)).toEqual({ num_inference_steps: 3, guidance_scale: 1, flow_shift: 3, ...a });
    expect(conValoresDelModelo("/no/existe", a)).toBe(a);
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe("plan de una escena", () => {
  it("usa el prompt de la imagen de MPT y la duración de la escena", () => {
    const p = proyectoDePrueba();
    p.assets["clip-02"]!.regenerar = { prompt: "decaying lighthouse" };
    const plan = planearPlano(p, "2", { camara: { movimiento: "acercar" } });
    expect(plan).toMatchObject({ escena: "e02", numero: 2, origenPrompt: "imagen", promptBase: "decaying lighthouse", prompt: "decaying lighthouse, camera slowly pushes in", conImagen: true, velocidad: null, avisos: [] });
    expect(plan.segundos).toBeCloseTo(plan.duracionEscena);
    // La primera escena cubre también la entrada en silencio.
    expect(planearPlano(p, "1").largo).toBeCloseTo(planearPlano(p, "1").duracionEscena + 0.3);
  });

  it("un poco más corto se pasa más lento; mucho más corto se repite y avisa", () => {
    const p = proyectoDePrueba();
    const lento = planearPlano(p, "e02", { segundos: 2.5 });
    expect(lento.velocidad).toBeCloseTo(2.5 / lento.largo, 3);
    expect(lento.notas.join(" ")).toMatch(/más lento/);
    expect(lento.avisos).toEqual([]);
    const corto = planearPlano(p, "e02", { segundos: 1 });
    expect(corto.velocidad).toBeNull();
    expect(corto.avisos.join(" ")).toMatch(/se repite/);
    expect(velocidadParaLlenar(5, 5.7)).toBe(0.877);
    expect(velocidadParaLlenar(5, 5)).toBeNull();
    expect(velocidadParaLlenar(2, 6)).toBeNull();
  });

  it("sin prompt guardado usa el texto de la escena y lo dice; lo pedido manda", () => {
    const p = proyectoDePrueba();
    const plan = planearPlano(p, "e01");
    expect(plan.origenPrompt).toBe("texto");
    expect(plan.promptBase).toBe("Escena 1 dice GTA seis.");
    expect(plan.notas[0]).toMatch(/Más opciones/);
    expect(planearPlano(p, "e01", { prompt: " waves " }).promptBase).toBe("waves");
  });

  it("errores claros: escena que no existe, I2V sin imagen, licencia de uso personal", () => {
    const p = proyectoDePrueba();
    expect(() => planearPlano(p, "e09")).toThrow(/No hay escena e09 \(hay 3\)/);
    expect(() => planearPlano(p, "e01", { modelo: "i2v", sinImagen: true })).toThrow(/necesita partir de la imagen/);
    expect(planearPlano(p, "e01", { modelo: "ltx2" }).avisos.join(" ")).toMatch(/sólo para uso personal/);
  });
});

describe("instalación con un clic", () => {
  it("Python 3.11, PyTorch 2.10 con CUDA 13 y las dependencias con PyTorch fijado", () => {
    const c = comandosWan2gp("/h/Wan2GP", "/h/Wan2GP/venv/bin/python");
    expect(c.map((x) => x.paso)).toEqual(["python", "pytorch", "dependencias"]);
    expect(c[0]!.args).toEqual(["venv", "--python", "3.11", "/h/Wan2GP/venv"]);
    expect(c[1]!.args).toContain("torch==2.10.0");
    expect(c[1]!.args.slice(-2)).toEqual(["--index-url", INDICE_TORCH]);
    // Sin mezclar índices: PyTorch queda fijado por restricciones, no por un índice extra.
    expect(c[2]!.args).toEqual(["pip", "install", "--python", "/h/Wan2GP/venv/bin/python", "-r", "/h/Wan2GP/requirements.txt", "-c", "/h/Wan2GP/venv/geeper-restricciones.txt", "--exclude-newer", FECHA_CORTE]);
    // Nada publicado después del commit fijado (reproducible y sin paquetes de hace minutos).
    expect(FECHA_CORTE).toMatch(/^2026-12-16T/);
    expect(c.flatMap((x) => x.args)).not.toContain("unsafe-best-match");
  });
});

describe("etapas en palabras simples", () => {
  it("lo que se ve en Trabajos", () => {
    expect(etapaDePlano({ fase: "descargando", bytes: 3.2 * 1024 ** 3, avance: 0.02 })).toBe("Bajando el modelo (sólo la primera vez): 3.2 GB");
    expect(etapaDePlano({ fase: "generando", paso: 2, pasos: 3, avance: 0.5 })).toBe("Animando: paso 2 de 3");
    expect(etapaDePlano({ fase: "decodificando", avance: 0.95 })).toBe("Armando el video");
  });
});

describe("salida de wgp.py", () => {
  it("avance por fases, que nunca baja y sin repetir", () => {
    const leer = crearLectorAvance();
    const ev: Avance[] = [
      ...leer("Loading Model x\n  [3/3] Loading weights\n"),
      ...leer("  [1/4] Denoising | 1s\r  [2/4] Denoising | 2s\r  [2/4] Deno"),
      ...leer("ising | 2s\n  [0/12] Loading again\n  [1/1] VAE Decoding\n  Saving File x\n"),
    ];
    expect(ev.map((e) => e.fase)).toEqual(["cargando", "cargando", "generando", "generando", "cargando", "decodificando", "guardando"]);
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.avance).toBeGreaterThanOrEqual(ev[i - 1]!.avance);
    expect(ev[3]).toMatchObject({ paso: 2, pasos: 4 });
  });

  it("videos largos por partes (InfiniteTalk): el avance es de todo el video, no se queda en «Cargando»", () => {
    const leer = crearLectorAvance();
    // Líneas reales de wgp.log (presentador de 29 s, 10 partes).
    const ev: Avance[] = [
      ...leer("Loading Model 'ckpts/wan2.1_image2video_480p_14B.safetensors' ...\n  [3/3] Loading - Weights Loaded\n"),
      ...leer("  [0/24] Sliding Window 1/10 - Encoding Text Prompt | 0.2s\n  [0/4] Sliding Window 1/10 - Denoising | 10.0s\n"),
      ...leer("  [1/4] Sliding Window 1/10 - Denoising | 41.4s / 2m 15s\r  [1/4] Sliding Window 1/10 - Denoising | 42.9s / 2m 15s\r"),
      ...leer("  [4/4] Sliding Window 1/10 - VAE Decoding | 2m 08s\n  [0/4] Sliding Window 2/10 - Denoising | 2m 30s\n"),
      ...leer("  [2/4] Sliding Window 10/10 - Denoising | 20m 01s\n"),
    ];
    const partes = ev.filter((e) => e.ventanas);
    expect(partes.every((e) => e.fase === "generando" && e.ventanas === 10)).toBe(true);
    expect(partes.find((e) => e.paso === 1)).toMatchObject({ ventana: 1, paso: 1, pasos: 4 });
    expect(partes.filter((e) => e.ventana === 1 && e.paso === 1)).toHaveLength(1);
    for (let i = 1; i < ev.length; i++) expect(ev[i]!.avance).toBeGreaterThanOrEqual(ev[i - 1]!.avance);
    const ultima = partes.at(-1)!;
    expect(ultima).toMatchObject({ ventana: 10, paso: 2 });
    expect(ultima.avance).toBeGreaterThan(0.9);
    expect(etapaDePlano(ultima)).toBe("Generando: parte 10 de 10, paso 2 de 4");
  });

  it("ruta guardada: gana la última (posproceso)", () => {
    expect(rutaGuardada("Video file saved to Path: /o/a.mp4\nRemuxed Video saved to Path: /o/b.mp4 \n")).toBe("/o/b.mp4");
    expect(rutaGuardada("nada")).toBeNull();
  });

  it("éxito sólo con código 0 y la cola completa; si no, explica el fallo", () => {
    expect(resumirCorrida(0, null, "Video file saved to Path: /o/a.mp4\nQueue completed: 1/1 tasks in 3s")).toEqual({ ok: true, ruta: "/o/a.mp4" });
    const parcial = resumirCorrida(0, null, "Queue completed: 0/1 tasks in 3s");
    expect(parcial.ok).toBe(false);
    expect(!parcial.ok && parcial.error).toMatch(/0 de 1/);
    const oom = resumirCorrida(1, null, "Traceback (most recent call last):\ntorch.OutOfMemoryError: CUDA out of memory.");
    expect(!oom.ok && oom.error).toMatch(/sin memoria/);
    const falta = resumirCorrida(1, null, "File not found for 'image_start': /x.png");
    expect(!falta.ok && falta.error).toMatch(/«image_start»: \/x\.png/);
    const exc = resumirCorrida(1, null, "Traceback (most recent call last):\n  File x\nValueError: malo");
    expect(!exc.ok && exc.error).toMatch(/^ValueError: malo/);
    const senal = resumirCorrida(null, "SIGTERM", "");
    expect(!senal.ok && senal.error).toMatch(/se detuvo \(SIGTERM\)/);
  });
});

describe("instalación de Wan2GP", () => {
  it("dice qué falta", () => {
    expect(faltaEnInstalacion(instalacionWan2gp("/no/existe", "/no/python"))).toMatch(/No está Wan2GP/);
    expect(faltaEnInstalacion(instalacionWan2gp(os.tmpdir(), process.execPath))).toMatch(/wgp\.py/);
    expect(faltaEnInstalacion(instalacionWan2gp(FALSO, "/no/python"))).toMatch(/Python/);
    expect(faltaEnInstalacion(falso())).toBeNull();
  });

  it("estado de los modelos: defaults/*.json y pesos en ckpts/", async () => {
    const dir = await tmp("wan2gp-inst-");
    await fs.mkdir(path.join(dir, "defaults"));
    await fs.mkdir(path.join(dir, "ckpts"));
    const def = (urls: unknown) => JSON.stringify({ model: { name: "x", URLs: urls } });
    await fs.writeFile(path.join(dir, "defaults", "ti2v_2_2.json"), def(["https://hf.co/x/resolve/main/wan5b.safetensors", "https://hf.co/x/resolve/main/wan5b_int8.safetensors"]));
    await fs.writeFile(path.join(dir, "defaults", "i2v_2_2.json"), def(["https://hf.co/x/resolve/main/i2v.safetensors"]));
    await fs.writeFile(path.join(dir, "ckpts", "wan5b_int8.safetensors"), "");
    // FastWan («rápido») nombra los pesos de ti2v_2_2 en vez de listarlos.
    await fs.writeFile(path.join(dir, "defaults", "ti2v_2_2_fastwan.json"), def("ti2v_2_2"));
    expect(estadoModelos(instalacionWan2gp(dir, process.execPath))).toEqual({ rapido: "listo", ti2v: "listo", i2v: "sin-pesos", ltx2: "no-existe", magi2: "no-existe" });
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe("correr wgp.py (falso)", () => {
  const ajustes = (prompt: string) => ajustesWan2gp(modeloPlano("ti2v"), { prompt, formato: "9:16", segundos: 2, semilla: 7, imagen: "/p/img.png" });

  it("prueba (--dry-run) sin GPU", async () => {
    const dir = await tmp("wan2gp-prueba-");
    expect(await probarWan2gp(falso(), ajustes("ok"), dir)).toEqual({ ok: true, mensaje: "Wan2GP validó la tarea de prueba." });
    expect((await probarWan2gp(instalacionWan2gp("/no/existe"), ajustes("ok"), dir)).ok).toBe(false);
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("genera: escribe los ajustes, avisa el avance, deja el log y devuelve el video", async () => {
    const dir = await tmp("wan2gp-corrida-");
    const ev: Avance[] = [];
    const video = await generarPlano({ instalacion: falso(), ajustes: ajustes("ok"), dirCorrida: dir, gpuSolo: false, alAvanzar: (a) => ev.push(a) });
    expect(video).toBe(path.join(dir, "out", "seed7_ok.mp4"));
    expect(JSON.parse(await fs.readFile(path.join(dir, "ajustes.json"), "utf8"))).toMatchObject({ image_prompt_type: "S", video_length: 49 });
    expect(ev.map((e) => e.fase)).toEqual(["cargando", "generando", "generando", "decodificando", "guardando"]);
    await new Promise((r) => setTimeout(r, 50));
    const log = await fs.readFile(path.join(dir, "wgp.log"), "utf8");
    expect(log).toMatch(/PYTHONUNBUFFERED=1/);
    expect(log).toMatch(/image_start=\/p\/img\.png tipo=S/);
    await fs.rm(dir, { recursive: true, force: true });
  });

  it("un fallo de wgp.py llega explicado", async () => {
    const dir = await tmp("wan2gp-falla-");
    await expect(generarPlano({ instalacion: falso(), ajustes: ajustes("fail"), dirCorrida: dir, gpuSolo: false })).rejects.toThrow(/sin memoria/);
    await fs.rm(dir, { recursive: true, force: true });
  });

  it.skipIf(process.platform === "win32")("cancelar mata wgp.py y sus hijos, y suelta la GPU", async () => {
    const dir = await tmp("wan2gp-cancela-");
    const ac = new AbortController();
    const corrida = generarPlano({ instalacion: falso(), ajustes: ajustes("hang"), dirCorrida: dir, gpuSolo: false, signal: ac.signal, alAvanzar: () => ac.abort() });
    await expect(corrida).rejects.toThrow(/se detuvo/);
    const pid = Number(await fs.readFile(path.join(dir, "out", "hijo.pid"), "utf8"));
    for (let i = 0; i < 20 && vivo(pid); i++) await new Promise((r) => setTimeout(r, 100));
    expect(vivo(pid)).toBe(false);
    await new Promise((r) => setTimeout(r, 100));
    expect(existsSync(process.env.GPU_LOCK!)).toBe(false);
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe.skipIf(process.platform === "win32")("vigilante de Wan2GP colgado", () => {
  const pedido = (prompt: string) => ajustesWan2gp(modeloPlano("ti2v"), { prompt, formato: "9:16", segundos: 2, semilla: 7 });
  // 1,5 s sin señales; las esperas de estas pruebas duran más que eso.
  beforeEach(() => void vi.stubEnv("GEEPER_WAN2GP_SIN_SENALES_MIN", "0.025"));
  afterEach(() => void vi.unstubAllEnvs());

  it("sin señales: cierra el proceso y sus hijos, suelta la tarjeta y falla con un mensaje claro", async () => {
    const dir = await tmp("wan2gp-colgado-");
    const error = await generarPlano({ instalacion: falso(), ajustes: pedido("hang"), dirCorrida: dir, gpuSolo: false }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Wan2gpColgado);
    expect(explicarError((error as Error).message).simple).toMatch(/^La IA dejó de responder.*Pulsa «Volver a intentar» cuando quieras\.$/);
    const pid = Number(await fs.readFile(path.join(dir, "out", "hijo.pid"), "utf8"));
    await vi.waitFor(() => expect(vivo(pid)).toBe(false), 3000);
    await vi.waitFor(() => expect(existsSync(process.env.GPU_LOCK!)).toBe(false), 3000);
    await fs.rm(dir, { recursive: true, force: true });
  }, 20_000);

  it("una descarga callada que sigue creciendo no se corta", async () => {
    const dir = await tmp("wan2gp-baja-");
    const wan = path.join(dir, "wan");
    await fs.mkdir(path.join(wan, "ckpts"), { recursive: true });
    await fs.copyFile(path.join(FALSO, "wgp.py"), path.join(wan, "wgp.py"));
    await expect(generarPlano({ instalacion: instalacionWan2gp(wan, process.execPath), ajustes: pedido("baja"), dirCorrida: dir, gpuSolo: false })).resolves.toMatch(/seed7_baja\.mp4$/);
    await fs.rm(dir, { recursive: true, force: true });
  }, 20_000);

  it("esperar el turno dentro de gpu-solo no cuenta, y se avisa quién usa la tarjeta", async () => {
    vi.stubEnv("ESPERA_FALSA", "4");
    const dir = await tmp("wan2gp-espera-");
    const ev: Avance[] = [];
    await expect(generarPlano({ instalacion: falso(), ajustes: pedido("ok"), dirCorrida: dir, gpuSolo: true, alAvanzar: (a) => ev.push(a) })).resolves.toMatch(/seed7_ok\.mp4$/);
    expect(ev.slice(0, 2).map((e) => e.fase)).toEqual(["esperando", "cargando"]);
    expect(etapaSimple(etapaDePlano(ev[0]!))).toBe("Esperando la tarjeta de video (la usa un video nuevo)");
    await fs.rm(dir, { recursive: true, force: true });
  }, 20_000);

  it("colgado después del turno: gpu-solo alcanza a restaurar", async () => {
    vi.stubEnv("ESPERA_FALSA", "0.2");
    await fs.rm(path.join(HERRAMIENTAS, "restaurado"), { force: true });
    const dir = await tmp("wan2gp-solo-colgado-");
    await expect(generarPlano({ instalacion: falso(), ajustes: pedido("terco"), dirCorrida: dir, gpuSolo: true })).rejects.toBeInstanceOf(Wan2gpColgado);
    expect(await fs.readFile(path.join(HERRAMIENTAS, "restaurado"), "utf8")).toBe("ok\n");
    await fs.rm(dir, { recursive: true, force: true });
  }, 20_000);

  it("el candado propio también avisa la espera, y la espera no cuenta", async () => {
    const dir = await tmp("wan2gp-candado-");
    const otro = await tomarGpu("cámara 3D escena 2", { esperar: true });
    setTimeout(() => otro!.liberar(), 3000);
    const ev: Avance[] = [];
    await generarPlano({ instalacion: falso(), ajustes: pedido("ok"), dirCorrida: dir, gpuSolo: false, alAvanzar: (a) => ev.push(a) });
    expect(ev[0]).toMatchObject({ fase: "esperando", quien: "cámara 3D escena 2" });
    await fs.rm(dir, { recursive: true, force: true });
  }, 20_000);

  it("dice quién usa la tarjeta sin rutas ni comandos", () => {
    expect(nombreDueno("pid 7 desde 2026-12-24 10:00:00: /x/bin/gpu-solo /x/python /x/Wan2GP/wgp.py --process /x/a.json")).toBe("otra creación con IA");
    expect(nombreDueno("pid 7 desde 2026-12-24 10:00:00: /x/bin/basalt servir")).toBe("otro programa de esta PC");
  });

  it("en la voz, tras la espera vuelve la etapa que había", async () => {
    const etapas: [string, number][] = [];
    const h = conEspera({ dir: "/x", log: () => {}, signal: new AbortController().signal, etapa: async (e, p) => void etapas.push([e, p]) });
    await h.etapa("Voz nueva", 0.4);
    h.alAvanzar({ fase: "generando", avance: 0.5 });
    h.alAvanzar({ fase: "esperando", avance: 0.01, quien: "un video nuevo" });
    h.alAvanzar({ fase: "cargando", avance: 0.02 });
    expect(etapas).toEqual([["Voz nueva", 0.4], ["Esperando la tarjeta de video (la usa un video nuevo)", 0.4], ["Voz nueva", 0.4]]);
  });
});

describe("cancelar con gpu-solo", () => {
  it.skipIf(process.platform === "win32")("si wgp.py no se va con SIGTERM, el SIGKILL es sólo para él: gpu-solo alcanza a restaurar", async () => {
    const dir = await tmp("wan2gp-solo-");
    const ac = new AbortController();
    const a = ajustesWan2gp(modeloPlano("ti2v"), { prompt: "terco", formato: "9:16", segundos: 2, semilla: 7 });
    const corrida = generarPlano({ instalacion: falso(), ajustes: a, dirCorrida: dir, gpuSolo: true, signal: ac.signal, alAvanzar: () => ac.abort() });
    await expect(corrida).rejects.toThrow();
    expect(await fs.readFile(path.join(HERRAMIENTAS, "restaurado"), "utf8")).toBe("ok\n");
    await fs.rm(dir, { recursive: true, force: true });
  });
});

describe("post-proceso: ampliar y detallar el rostro", () => {
  // El wgp.py falso se copia a una carpeta temporal con su nombre real (faltaEnInstalacion exige «wgp.py»)
  // para poder poner la fuente y la corrida al lado, como en el equipo de verdad.
  const falsa = async (): Promise<InstalacionWan2gp> => {
    const dir = await tmp("wan2gp-post-");
    await fs.copyFile(path.join(FALSO, "wgp-postproceso.py"), path.join(dir, "wgp.py"));
    return instalacionWan2gp(dir, process.execPath);
  };
  const conFuente = async (nombre: string, contenido = "archivo falso") => {
    const dir = await tmp("wan2gp-fuente-");
    const fuente = path.join(dir, nombre);
    await fs.writeFile(fuente, contenido);
    return { dir, fuente };
  };

  it("«ampliar ×2» arma el modo edit_postprocessing con lanczos*2", () => {
    const a = ajustesPostproceso({ fuente: "/p/retrato.png", factor: 2 });
    expect(a).toMatchObject({ mode: "edit_postprocessing", spatial_upsampling: "lanczos*2", image_mode: 1, video_source: "/p/retrato.png" });
    expect(ajustesPostproceso({ fuente: "/p/v.mp4", factor: 1.5 }).spatial_upsampling).toBe("lanczos*1.5"); // con punto, como lo lee Wan2GP
  });

  it("«detallar el rostro al 70 %» manda el refiner y su valor en spatial_postprocessing_parameters", () => {
    const a = ajustesPostproceso({ fuente: "/p/v.mp4", metodo: "h3facerefine", fuerza: 0.7 });
    expect(a).toMatchObject({ image_mode: 0, spatial_upsampling: "h3facerefine", spatial_postprocessing_parameters: { face_strength: 0.7 } });
    expect(ajustesPostproceso({ fuente: "/p/v.mp4", metodo: "taomatefvsr" }).spatial_postprocessing_parameters).toEqual({ face_strength: FUERZA_ROSTRO.taomatefvsr });
  });

  it("rechaza lo que Wan2GP diría que no, y dice qué hay", () => {
    expect(() => ajustesPostproceso({ fuente: "  " })).toThrow(/Falta el archivo/);
    expect(() => ajustesPostproceso({ fuente: "/p/a.png", metodo: "otro" as never })).toThrow(/lanczos, h3facerefine, taomatefvsr/);
    expect(() => ajustesPostproceso({ fuente: "/p/a.txt" })).toThrow(/necesita ser una imagen o un video/);
    expect(() => ajustesPostproceso({ fuente: "/p/a.png", metodo: "h3facerefine" })).toThrow(/sólo funciona con videos/);
    expect(ajustesPostproceso({ fuente: "/p/a.png" }).spatial_upsampling).toBe("lanczos*1"); // sin factor no se amplía
    expect(() => ajustesPostproceso({ fuente: "/p/v.mp4", factor: 3 })).not.toThrow();
    expect(() => ajustesPostproceso({ fuente: "/p/v.mp4", factor: 2.7 })).toThrow(/Para ampliar hay que elegir una de estas/);
    expect(() => ajustesPostproceso({ fuente: "/p/v.mp4", metodo: "h3facerefine", fuerza: 1.2 })).toThrow(/va de 0 a 1 en pasos de 0,05/);
    expect(() => ajustesPostproceso({ fuente: "/p/a.png", fuerza: 0.7 })).toThrow(/no cambia el rostro/);
  });

  it("mejora una imagen y devuelve lo que quedó, sin tomar la GPU", async () => {
    const i = await falsa();
    const { dir, fuente } = await conFuente("retrato.png");
    const corrida = path.join(dir, "corrida");
    // El wgp.py falso no anuncia la ruta de las imágenes (como el real): se toma lo que quedó en out/.
    // Con semilla fija el nombre sale predecible: «seed<semilla>_mejorado.png» (Wan2GP no anuncia la ruta).
    const ajustes = ajustesPostproceso({ fuente, factor: 2, semilla: 7 });
    expect(await correrPostproceso(i, ajustes, corrida)).toBe(path.join(corrida, "out", "seed7_mejorado.png"));
    expect(JSON.parse(await fs.readFile(path.join(corrida, "ajustes.json"), "utf8"))).toMatchObject({ spatial_upsampling: "lanczos*2" });
    // Del log sólo se comprueba que exista: en este sandbox los hijos reciben un socket en sus tuberías y su
    // texto no llega al padre (se perdió también en las pruebas viejas de «correr wgp.py»). Afuera sí llega.
    expect(existsSync(path.join(corrida, "wgp.log"))).toBe(true);
    // Sin candado: la pasada es de CPU y no puede frenar a quien está viendo algo.
    expect(existsSync(process.env.GPU_LOCK!)).toBe(false);
    await fs.rm(dir, { recursive: true, force: true });
  }, 60000);

  it("mejora un video y dice por qué falla si la pasada no se puede correr", async () => {
    const i = await falsa();
    const { dir, fuente } = await conFuente("toma.mp4");
    const ajustes = ajustesPostproceso({ fuente, metodo: "h3facerefine" });
    // El video sí se anuncia («Video file saved to Path: …»), así que esa ruta es la que se devuelve.
    expect(await correrPostproceso(i, ajustes, path.join(dir, "corrida"))).toBe(path.join(dir, "corrida", "out", `seed${ajustes.seed}_mejorado.mp4`));
    await expect(correrPostproceso(instalacionWan2gp("/no/existe"), ajustes, dir)).rejects.toThrow(/No está Wan2GP/);
    await expect(correrPostproceso(i, { ...ajustes, video_source: path.join(dir, "nada.mp4") }, dir)).rejects.toThrow(/No se encontró «nada\.mp4»/);
    await fs.rm(dir, { recursive: true, force: true });
  }, 60000);
});

describe("lenguaje de cámara", () => {
  it("arma el prompt con movimiento, cámara, lente, focal y apertura", () => {
    const c = camaraDe({ movimiento: "acercar", camara: "pelicula-16mm", lente: "anamorfico", focal: "35", apertura: "f/1.4" });
    expect(promptConCamara("a lighthouse at dusk", c)).toBe(
      "a lighthouse at dusk, camera slowly pushes in, shot on a classic 16mm film camera, using a classic anamorphic lens at 35mm (natural cinematic perspective), aperture f/1.4, shallow depth of field, creamy bokeh",
    );
    expect(promptConCamara("x", camaraDe({}))).toBe("x");
  });

  it("cada opción tiene su nombre en español", () => {
    expect(Object.keys(NOMBRES.movimiento).sort()).toEqual(Object.keys(MOVIMIENTOS).sort());
    expect(Object.keys(NOMBRES.lente).sort()).toEqual(Object.keys(LENTES).sort());
    expect(Object.keys(NOMBRES.camara).sort()).toEqual(Object.keys(CAMARAS).sort());
  });

  it("rechaza lo que no existe y dice qué hay", () => {
    expect(() => camaraDe({ lente: "ojo-de-pez" })).toThrow(/Lente desconocido: ojo-de-pez \(hay: tilt-shift/);
    expect(() => camaraDe({ focal: "40" })).toThrow(/Focal desconocido/);
  });
});

describe("acelerador del I2V 14B", () => {
  it("usa Lightning de 4 pasos salvo que se pidan pasos", () => {
    expect(aceleradorDe("i2v")).toBe(LIGHTNING_I2V);
    expect(aceleradorDe("i2v", 30)).toEqual({});
    expect(aceleradorDe("rapido")).toEqual({});
  });
});

describe("dónde guarda Wan2GP cada peso", () => {
  it("«url|carpeta» va en esa subcarpeta de ckpts, como Chatterbox", () => {
    expect(rutaPeso("https://huggingface.co/DeepBeepMeep/TTS/resolve/main/t3_mtl23ls_v2.safetensors|chatterbox"))
      .toBe(path.join("chatterbox", "t3_mtl23ls_v2.safetensors"));
    expect(rutaPeso("https://x/y/modelo.safetensors")).toBe("modelo.safetensors");
  });

  it("no sale de ckpts y deja la carpeta de LoRAs al archivo solo", () => {
    expect(rutaPeso("https://x/a.pt|../../fuera")).toBe(path.join("fuera", "a.pt"));
    expect(rutaPeso("https://x/a.pt|%lora_dir")).toBe("a.pt");
  });
});

it("Wan2GP fija menos RAM cuando el equipo tiene poca libre", () => {
  const gb = 1024 ** 3;
  expect(ramFijable(25 * gb, 32 * gb)).toBe("0.46");
  expect(ramFijable(9 * gb, 32 * gb)).toBe("0.20");
  expect(ramFijable(60 * gb, 64 * gb)).toBe("0.60");
  // Un clip largo deja más sin fijar.
  expect(ramFijable(25 * gb, 32 * gb, 11)).toBe("0.34");
});

it("si el equipo cierra Wan2GP por falta de RAM, el aviso lo dice", () => {
  const r = resumirCorrida(241, null, "[1/8] Sliding Window 2/7 - Denoising");
  expect(r.ok).toBe(false);
  const { simple, detalle } = explicarError(r.ok ? "" : r.error);
  expect(simple).toContain("se le acabó la memoria");
  expect(detalle).toContain("código 241");
});

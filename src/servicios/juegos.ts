/**
 * «Juegos»: lo que toca el disco y los procesos (las reglas y textos están en juegos-texto.ts).
 *
 * Cada juego vive en `~/geeper-data/juegos/<id>/`:
 *   juego.json      lo que se sabe de él (MetaJuego)
 *   codigo/         el proyecto Phaser + Vite que escribe OpenGame; `codigo/dist/` es lo que se juega
 *   portada.png     la captura de la revisión
 *   grabaciones/    partidas grabadas desde Geeper, en MP4
 *   registros/      la salida completa del agente de cada vuelta (stream-json)
 *
 * El agente es OpenGame (en `<herramientas>/opengame`, fijado a un commit), que habla con el puente local
 * (juegos-puente.ts): texto con llama.cpp y dibujos con Z-Image. Todo el trabajo tiene la tarjeta entera.
 */
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import { promisify } from "node:util";
import { tomarGpu } from "@/lib/gpu";
import { comandoGpuSolo } from "@/lib/gpu-solo";
import { abrirPuente, motorLlama, type Dibujar, type MotorTexto } from "./juegos-puente";
import {
  ajustesAgente, erroresDelJuego, etapaDeHerramienta, IdJuego, leerEventos, MetaJuego, MOTORES_JUEGO, pantallaVacia,
  problemasParaAgente, promptAgente, reglasGeeper, slugJuego, SONIDOS_JUEGO, tituloProvisional,
  type MotorJuego, type PedidoJuego,
} from "@/lib/juegos-texto";
import { pausarParaWan, reanudarLuego } from "@/lib/liberar-mpt";
import { LLAMA_MODELO, LLAMA_SERVER, QWEN4_GGUF } from "./llama-local";
import { abrirNavegador, rutaChrome } from "@/lib/navegador";
import { ESCRITORIO, pythonDeVenv } from "@/lib/plataforma";
import { rutaSonidoLibre, sonidoLibre } from "@/lib/audio-libre";
import { correr, matarArbol, type Registro } from "@/lib/proceso";
import { dirDatos, ESTUDIO, FFMPEG, GPU_SOLO_BIN } from "@/lib/rutas";
import { faltaEnInstalacion, generarImagenes, instalacionWan2gp } from "@/lib/wan2gp";
import { anotarNegocio } from "@/lib/pertenencia";

const ejecutar = promisify(execFile);

// ── Dónde está cada cosa ─────────────────────────────────────────────────────────────────────────

export const OPENGAME_REPO = "https://github.com/leigest519/OpenGame.git";
/** Commit probado (v0.6.0, 2026-09-03). Cambiarlo es como subir una versión: revisar prompts y herramientas. */
export const OPENGAME_COMMIT = "c9bea37786af524bf3bbe802f2b67d23816fa5c0";
/**
 * En Linux la app de escritorio y el estudio conviven en la misma computadora: la pieza que la app no tiene en su
 * carpeta de herramientas la toma del estudio (~/dev/video-tools), que es donde se preparó el creador de juegos.
 */
function pieza(...partes: string[]): string {
  const propia = path.join(ESTUDIO, ...partes);
  const delEstudio = path.join(os.homedir(), "dev", "video-tools", ...partes);
  return ESCRITORIO && process.platform === "linux" && !existsSync(propia) && existsSync(delEstudio) ? delEstudio : propia;
}

export const OPENGAME_DIR = process.env.GEEPER_OPENGAME ?? pieza("opengame");
export const OPENGAME_CLI = path.join(OPENGAME_DIR, "dist", "cli.js");
export const PLANTILLAS_JUEGO = path.join(OPENGAME_DIR, "agent-test", "templates");
export const DOCS_JUEGO = path.join(OPENGAME_DIR, "agent-test", "docs");
const PROMPT_BASE = path.join(OPENGAME_DIR, "agent-test", "prompts", "custom.md");
/** Las dependencias de la plantilla (Phaser, Vite, Vitest…), instaladas una vez y enlazadas en cada juego. */
export const MODULOS_JUEGO = process.env.GEEPER_OPENGAME_MODULOS ?? pieza("opengame-modulos");
/** Python con symusic: OpenGame pasa a WAV la música que escribe el modelo (notación ABC), en CPU. */
export const VENV_AUDIO_JUEGO = pieza("venvs", "opengame-audio");
export const PYTHON_AUDIO_JUEGO = pythonDeVenv(VENV_AUDIO_JUEGO);

/**
 * El GGUF de cada motor. «Calidad» es Qwen4 35B (en dos partes: llama.cpp encuentra la segunda junto a la
 * primera), con el adaptador de código si está; si no, el Qwen3.8 27B a 4 bits de antes. «Rápido» usa el mismo modelo que el resto de Geeper.
 */
export const GGUF_JUEGO: Record<MotorJuego, string> = {
  calidad: process.env.GEEPER_JUEGOS_GGUF ?? (existsSync(QWEN4_GGUF) ? QWEN4_GGUF : pieza("modelos", "gguf", "qwen3.8-27b.gguf")),
  rapido: process.env.GEEPER_JUEGOS_GGUF_RAPIDO ?? LLAMA_MODELO,
};
/** Contexto de llama.cpp. OpenGame supone 128K para un modelo que no conoce: se resume antes de llenarlo. */
/** llama.cpp: el de la app o, si no lo tiene, el del estudio. */
const SERVIDOR_JUEGO = existsSync(LLAMA_SERVER) ? LLAMA_SERVER : pieza("src", "llama.cpp", "build", "bin", "llama-server");
const CONTEXTO = Number(process.env.GEEPER_JUEGOS_CONTEXTO ?? 65_536);
const LIMITE_OPENGAME = 131_072;
/** Un juego grande con el modelo de calidad (~10 tokens/s) puede llevar horas; más que esto es un atasco. */
const TOPE_AGENTE_MS = Number(process.env.GEEPER_JUEGOS_TOPE_MIN ?? 300) * 60_000;
/** Vueltas extra para arreglar lo que vio la revisión en el navegador. */
const MAX_ARREGLOS = 2;

export const dirJuegos = () => path.join(dirDatos(), "juegos");
export const dirJuego = (id: string) => path.join(dirJuegos(), IdJuego.parse(id));
const dirCodigo = (id: string) => path.join(dirJuego(id), "codigo");
const archivoMeta = (id: string) => path.join(dirJuego(id), "juego.json");

// ── ¿Está todo? ──────────────────────────────────────────────────────────────────────────────────

export interface Falta {
  que: string;
  /** Geeper lo puede preparar solo con «Preparar Juegos» (juegos-instalar.ts). */
  instalable: boolean;
}

/** Lo que falta para crear juegos con ese motor (vacío: todo listo). */
export function faltaParaJuegos(motor: MotorJuego = "calidad"): Falta[] {
  if (process.platform !== "linux") return [{ que: "Crear juegos funciona por ahora sólo en la computadora del estudio (Linux).", instalable: false }];
  const f: Falta[] = [];
  if (!existsSync(OPENGAME_CLI) || !existsSync(PROMPT_BASE)) f.push({ que: "Falta preparar el creador de juegos.", instalable: true });
  else if (!existsSync(path.join(MODULOS_JUEGO, "node_modules", "phaser"))) f.push({ que: "Falta preparar las piezas base de los juegos.", instalable: true });
  if (!existsSync(PYTHON_AUDIO_JUEGO)) f.push({ que: "Falta preparar la música de los juegos.", instalable: true });
  if (!existsSync(SERVIDOR_JUEGO)) f.push({ que: "Falta el motor de texto local (llama.cpp). Pídeselo a Claude Code: «compila llama.cpp para Geeper».", instalable: false });
  if (!existsSync(GGUF_JUEGO[motor])) f.push({ que: `Falta el modelo de texto «${MOTORES_JUEGO[motor].nombre}» (${path.basename(GGUF_JUEGO[motor])}).`, instalable: false });
  const wan = faltaEnInstalacion(instalacionWan2gp());
  if (wan) f.push({ que: `Para dibujar los personajes hace falta Wan2GP: ${wan}`, instalable: false });
  return f;
}

// ── Juegos guardados ─────────────────────────────────────────────────────────────────────────────

const ahoraIso = () => new Date().toISOString();

export async function leerJuego(id: string): Promise<MetaJuego> {
  const texto = await fs.readFile(archivoMeta(id), "utf8").catch(() => null);
  if (texto === null) throw Object.assign(new Error("Ese juego ya no existe."), { status: 404 });
  return MetaJuego.parse(JSON.parse(texto));
}

export async function guardarJuego(meta: MetaJuego): Promise<void> {
  const destino = archivoMeta(meta.id);
  const tmp = `${destino}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(MetaJuego.parse(meta), null, 2));
  await fs.rename(tmp, destino);
}

export interface FilaJuego extends MetaJuego {
  portada: boolean;
  jugable: boolean;
  grabaciones: number;
}

export async function listarJuegos(): Promise<FilaJuego[]> {
  const nombres = await fs.readdir(dirJuegos()).catch(() => [] as string[]);
  const filas = await Promise.all(nombres.filter((n) => IdJuego.safeParse(n).success).map(async (n) => {
    try {
      const meta = await leerJuego(n);
      return { ...meta, portada: existsSync(path.join(dirJuego(n), "portada.png")), jugable: existsSync(path.join(dirCodigo(n), "dist", "index.html")), grabaciones: (await listarGrabaciones(n)).length };
    } catch {
      return null;
    }
  }));
  return filas.filter((f): f is FilaJuego => !!f).sort((a, b) => b.actualizado.localeCompare(a.actualizado));
}

export async function crearJuego(p: PedidoJuego): Promise<MetaJuego> {
  const id = slugJuego(p.descripcion);
  await fs.mkdir(dirJuego(id), { recursive: true });
  const meta: MetaJuego = {
    id, titulo: tituloProvisional(p.descripcion), descripcion: p.descripcion, motor: p.motor,
    creado: ahoraIso(), actualizado: ahoraIso(), estado: "nuevo", cambios: [], revision: null, tipo: null,
  };
  await guardarJuego(meta);
  anotarNegocio(`juegos:${id}`);
  return meta;
}

export async function renombrarJuego(id: string, titulo: string): Promise<MetaJuego> {
  const meta = await leerJuego(id);
  const limpio = titulo.trim().slice(0, 80);
  if (!limpio) throw new Error("Ponle un nombre.");
  const nuevo = { ...meta, titulo: limpio, actualizado: ahoraIso() };
  await guardarJuego(nuevo);
  return nuevo;
}

// ── El trabajo: tarjeta, puente, agente, armado y revisión ───────────────────────────────────────

export interface Ayudas {
  log: Registro;
  etapa: (texto: string, progreso: number) => Promise<void> | void;
  signal: AbortSignal;
}

/**
 * Toma toda la tarjeta para el trabajo entero. Con gpu-solo (esta PC) también se pausan los contenedores
 * de MPT que ocupan memoria, y vuelven solos al soltarla (o si el worker muere: se cierra la entrada del
 * `read` y gpu-solo restaura). Sin gpu-solo (otra instalación), el candado de gpu.ts.
 */
async function tomarTarjeta(descripcion: string, a: Ayudas): Promise<{ soltar(): void }> {
  const alEsperar = (quien: string) => void a.etapa(`Esperando la tarjeta gráfica (la usa: ${quien.slice(0, 80)})`, 0.01);
  if (!existsSync(GPU_SOLO_BIN)) {
    const c = await tomarGpu(descripcion, { esperar: true, signal: a.signal, alEsperar });
    await pausarParaWan(a.log).catch(() => []);
    return { soltar: () => (c?.liberar(), reanudarLuego()) };
  }
  const c = comandoGpuSolo("bash", ["-c", "echo LISTO; read -r _", `geeper:${descripcion}`]);
  const hijo = spawn(c.cmd, c.args, { stdio: ["pipe", "pipe", "pipe"], detached: true, windowsHide: true });
  await new Promise<void>((ok, mal) => {
    const cancelar = () => {
      matarArbol(hijo);
      mal(new Error("Cancelado"));
    };
    a.signal.addEventListener("abort", cancelar, { once: true });
    hijo.stderr?.on("data", (d: Buffer) => {
      const t = d.toString();
      const m = /ocupada por: (.*?)\. Esperando/.exec(t);
      if (m) alEsperar(m[1]!);
      else if (t.trim()) a.log(t.trim());
    });
    hijo.stdout?.on("data", (d: Buffer) => {
      if (d.toString().includes("LISTO")) {
        a.signal.removeEventListener("abort", cancelar);
        ok();
      }
    });
    hijo.once("exit", (codigo) => mal(new Error(`No se pudo tomar la tarjeta (gpu-solo salió con ${codigo}).`)));
    hijo.once("error", mal);
  });
  return {
    soltar: () => {
      hijo.stdin?.end();
      // Si en 60 s no salió (restaurar MPT tarda unos segundos), se corta.
      setTimeout(() => matarArbol(hijo), 60_000).unref();
    },
  };
}

/** Los efectos de sonido ya hechos, en MP3 (lo leen todos los navegadores). Los que ya están no se tocan. */
export async function ponerSonidosDeJuego(codigo: string): Promise<void> {
  const dir = path.join(codigo, "public", "assets", "sfx");
  await fs.mkdir(dir, { recursive: true });
  await Promise.all(Object.entries(SONIDOS_JUEGO).map(async ([clave, id]) => {
    const s = sonidoLibre(id);
    const salida = path.join(dir, `${clave}.mp3`);
    if (s && !existsSync(salida)) await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaSonidoLibre(s), "-c:a", "libmp3lame", "-q:a", "4", salida], { timeout: 60_000 });
  }));
}

/** Deja la carpeta lista para el agente: sonidos, ajustes cerrados, prompt de sistema y dependencias enlazadas. */
async function prepararCarpeta(id: string): Promise<{ sistema: string; casa: string }> {
  const dir = dirJuego(id);
  const codigo = dirCodigo(id);
  await fs.mkdir(path.join(codigo, ".qwen"), { recursive: true });
  await ponerSonidosDeJuego(codigo);
  const umbral = Math.round(((CONTEXTO * 0.75) / LIMITE_OPENGAME) * 100) / 100;
  await fs.writeFile(path.join(codigo, ".qwen", "settings.json"), JSON.stringify(ajustesAgente({ plantillas: PLANTILLAS_JUEGO, docs: DOCS_JUEGO, umbralCompresion: umbral }), null, 2));
  // El prompt con el que OpenGame se evaluó, con las rutas de esta PC, más las reglas de Geeper.
  const base = (await fs.readFile(PROMPT_BASE, "utf8")).replace(/\{TEMPLATES_DIR\}/g, PLANTILLAS_JUEGO).replace(/\{DOCS_DIR\}/g, DOCS_JUEGO);
  const sistema = path.join(dir, "sistema.md");
  await fs.writeFile(sistema, base + reglasGeeper());
  // Las dependencias de la plantilla ya instaladas, con enlaces duros: no se bajan ni ocupan espacio otra vez.
  if (!existsSync(path.join(codigo, "node_modules"))) {
    await correr("cp", ["-al", path.join(MODULOS_JUEGO, "node_modules"), path.join(codigo, "node_modules")], { timeout: 5 * 60_000 });
  }
  // OpenGame guarda su historial en ~/.qwen: cada juego tiene su propia casa, sin los ajustes de la persona.
  const casa = path.join(dir, ".casa");
  await fs.mkdir(casa, { recursive: true });
  return { sistema, casa };
}

interface ResultadoAgente {
  ok: boolean;
  texto: string;
  turnos: number | null;
  fallosHerramienta: number;
  tipo: string | null;
}

/** Corre OpenGame sin ventana en la carpeta del juego y cuenta su avance en palabras. */
async function correrAgente(
  id: string,
  prompt: string,
  op: { url: string; modelo: string; sistema: string; casa: string; a: Ayudas; desde: number; hasta: number },
): Promise<ResultadoAgente> {
  const llave = "geeper-local";
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    HOME: op.casa,
    USERPROFILE: op.casa,
    // Cachés y datos de la persona: el banco de sonidos de symusic (~/.local/share/soundfont) se baja una vez.
    XDG_CACHE_HOME: process.env.XDG_CACHE_HOME ?? path.join(os.homedir(), ".cache"),
    XDG_DATA_HOME: process.env.XDG_DATA_HOME ?? path.join(os.homedir(), ".local", "share"),
    OPENAI_API_KEY: llave,
    OPENAI_BASE_URL: op.url,
    OPENAI_MODEL: op.modelo,
    OPENGAME_REASONING_PROVIDER: "openai-compat",
    OPENGAME_REASONING_API_KEY: llave,
    OPENGAME_REASONING_BASE_URL: op.url,
    OPENGAME_REASONING_MODEL: op.modelo,
    OPENGAME_IMAGE_PROVIDER: "openai-compat",
    OPENGAME_IMAGE_API_KEY: llave,
    OPENGAME_IMAGE_BASE_URL: op.url,
    OPENGAME_IMAGE_MODEL: "z-image",
    OPENGAME_AUDIO_PROVIDER: "openai-compat",
    OPENGAME_AUDIO_API_KEY: llave,
    OPENGAME_AUDIO_BASE_URL: op.url,
    OPENGAME_AUDIO_MODEL: op.modelo,
    PYTHON_PATH: PYTHON_AUDIO_JUEGO,
    BACKGROUND_REMOVAL_BACKEND: "imgly",
    GAME_TEMPLATES_DIR: PLANTILLAS_JUEGO,
    GAME_DOCS_DIR: DOCS_JUEGO,
    QWEN_SYSTEM_MD: op.sistema,
    MODEL_REQUEST_TIMEOUT: String(30 * 60_000),
    // Si el agente compila o prueba, que npm no corra scripts de instalación ni avise de nada por la red.
    npm_config_ignore_scripts: "true",
    npm_config_update_notifier: "false",
    npm_config_audit: "false",
    npm_config_fund: "false",
    DO_NOT_TRACK: "1",
    NO_COLOR: "1",
  };
  const args = [
    OPENGAME_CLI, "-p", prompt,
    "--approval-mode", "yolo",
    "--output-format", "stream-json",
    "--auth-type", "openai",
    "-m", op.modelo,
    "--openai-base-url", op.url,
    "--openai-api-key", llave,
    "--max-session-turns", "400",
  ];
  await fs.mkdir(path.join(dirJuego(id), "registros"), { recursive: true });
  const registro = createWriteStream(path.join(dirJuego(id), "registros", `${ahoraIso().replace(/[:.]/g, "-")}.jsonl`));
  const hijo: ChildProcess = spawn(process.execPath, args, { cwd: dirCodigo(id), env, stdio: ["ignore", "pipe", "pipe"], detached: true, windowsHide: true });

  const r: ResultadoAgente = { ok: false, texto: "", turnos: null, fallosHerramienta: 0, tipo: null };
  let escritos = 0;
  let avance = 0;
  let resto = "";
  let stderr = "";
  const contar = (linea: string) => {
    for (const e of leerEventos(linea)) {
      if (e.tipo === "herramienta") {
        if (e.nombre === "write_file" || e.nombre === "edit") escritos++;
        const et = etapaDeHerramienta(e.nombre, e.entrada, escritos);
        const archivo = typeof e.entrada.file_path === "string" ? ` · ${path.basename(e.entrada.file_path)}` : "";
        op.a.log(`[agente] ${e.nombre}${archivo}${typeof e.entrada.command === "string" ? ` · ${e.entrada.command.slice(0, 200)}` : ""}`);
        if (et) {
          avance = Math.max(avance, et.avance);
          void op.a.etapa(et.texto, op.desde + (op.hasta - op.desde) * avance);
        }
      } else if (e.tipo === "fallo-herramienta") {
        r.fallosHerramienta++;
        op.a.log(`[agente] falló una herramienta: ${e.texto}`);
      } else if (e.tipo === "clase") {
        r.tipo = e.clase;
      } else if (e.tipo === "texto") {
        op.a.log(`[agente] ${e.texto.slice(0, 600)}`);
      } else if (e.tipo === "fin") {
        r.ok = e.ok;
        r.texto = e.texto;
        r.turnos = e.turnos;
      }
    }
  };
  hijo.stdout?.on("data", (d: Buffer) => {
    registro.write(d);
    const partes = (resto + d.toString("utf8")).split("\n");
    resto = partes.pop() ?? "";
    for (const linea of partes) if (linea.trim()) contar(linea);
  });
  hijo.stderr?.on("data", (d: Buffer) => {
    stderr = (stderr + d.toString()).slice(-8000);
  });
  const cortar = () => matarArbol(hijo, { graciaMs: 10_000 });
  op.a.signal.addEventListener("abort", cortar, { once: true });
  const tope = setTimeout(() => {
    op.a.log(`El agente pasó de ${TOPE_AGENTE_MS / 60_000} min: lo detengo.`);
    cortar();
  }, TOPE_AGENTE_MS);
  try {
    const codigo = await new Promise<number | null>((ok, mal) => {
      hijo.once("error", mal);
      hijo.once("close", (c) => ok(c));
    });
    if (resto.trim()) contar(resto);
    if (op.a.signal.aborted) throw new Error("Cancelado");
    if (codigo !== 0 && !r.texto) r.texto = stderr.trim().split("\n").slice(-12).join("\n");
    if (stderr.trim()) op.a.log(`[agente, avisos] ${stderr.trim().split("\n").slice(-20).join("\n")}`);
    return r;
  } finally {
    clearTimeout(tope);
    op.a.signal.removeEventListener("abort", cortar);
    registro.end();
  }
}

/** Arma el juego con Vite (sin los scripts del proyecto: nada que haya escrito el agente corre aquí). */
export async function construirJuego(id: string): Promise<{ ok: boolean; error?: string }> {
  const codigo = dirCodigo(id);
  if (!existsSync(path.join(codigo, "package.json")) || !existsSync(path.join(codigo, "index.html"))) return { ok: false, error: "El agente no dejó un proyecto de juego (falta index.html o package.json)." };
  const vite = path.join(codigo, "node_modules", "vite", "bin", "vite.js");
  if (!existsSync(vite)) return { ok: false, error: "Falta Vite en las dependencias del juego." };
  const r = await correr(process.execPath, [vite, "build", "--base", "./", "--outDir", "dist", "--emptyOutDir", "--logLevel", "warn"], {
    cwd: codigo, timeout: 10 * 60_000, permitirFallo: true, env: { NO_COLOR: "1", CI: "1" },
  });
  if (r.codigo !== 0 || !existsSync(path.join(codigo, "dist", "index.html"))) return { ok: false, error: (r.stderr || r.stdout).trim().split("\n").slice(-25).join("\n") };
  return { ok: true };
}

const TIPOS_MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg",
  ".m4a": "audio/mp4", ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".wasm": "application/wasm", ".mp4": "video/mp4", ".webm": "video/webm", ".ico": "image/x-icon",
};
export const tipoMime = (archivo: string) => TIPOS_MIME[path.extname(archivo).toLowerCase()] ?? "application/octet-stream";

/** Servidor de archivos estáticos de `dist/` en un puerto libre (sólo para la revisión). */
async function servirCarpeta(dir: string): Promise<{ url: string; cerrar(): Promise<void> }> {
  const base = await fs.realpath(dir);
  const s = http.createServer((req, res) => {
    void (async () => {
      const rel = decodeURIComponent((req.url ?? "/").split("?")[0]!);
      const ruta = path.resolve(base, `.${rel.endsWith("/") ? `${rel}index.html` : rel}`);
      const real = await fs.realpath(ruta).catch(() => null);
      if (!real || (real !== base && !real.startsWith(base + path.sep))) return void res.writeHead(404).end();
      const datos = await fs.readFile(real).catch(() => null);
      if (!datos) return void res.writeHead(404).end();
      res.writeHead(200, { "content-type": tipoMime(real) }).end(datos);
    })().catch(() => res.writeHead(500).end());
  });
  await new Promise<void>((ok) => s.listen(0, "127.0.0.1", () => ok()));
  return {
    url: `http://127.0.0.1:${(s.address() as AddressInfo).port}/`,
    cerrar: () => new Promise<void>((ok) => (s.closeAllConnections(), s.close(() => ok()))),
  };
}

/** Píxeles RGB de una miniatura (32×18) de la captura, para ver si quedó de un solo color. */
async function miniatura(png: string): Promise<Uint8Array> {
  const { stdout } = await ejecutar(FFMPEG, ["-v", "error", "-i", png, "-vf", "scale=32:18:flags=area", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { encoding: "buffer", timeout: 60_000, windowsHide: true });
  return new Uint8Array(stdout);
}

export interface RevisionNavegador {
  construyo: boolean;
  errorConstruir?: string;
  errores: string[];
  vacio: boolean;
  sinCanvas: boolean;
}

/**
 * Abre `dist/` en el Chrome sin ventana de Hyperframes (WebGL por software, sin tarjeta), espera, pulsa
 * Enter, Espacio y un clic al centro como haría alguien para empezar, y mira los errores de la consola y
 * si se dibuja algo. Deja la captura como portada. Es la idea de OpenGame-Bench (salud del armado y uso
 * visual), sin el juez con IA.
 */
export async function revisarEnNavegador(id: string, log: Registro, signal?: AbortSignal): Promise<RevisionNavegador> {
  const dist = path.join(dirCodigo(id), "dist");
  const pw = await import("playwright-core");
  const servidor = await servirCarpeta(dist);
  const nav = await abrirNavegador(() => pw.chromium.launch({
    executablePath: rutaChrome(),
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required", "--mute-audio"],
  }));
  const cerrar = () => void nav.close().catch(() => {});
  signal?.addEventListener("abort", cerrar, { once: true });
  const errores: string[] = [];
  try {
    const page = await nav.newPage({ viewport: { width: 1280, height: 720 } });
    page.on("console", (m) => {
      if (m.type() === "error") errores.push(m.text());
    });
    page.on("pageerror", (e) => errores.push(e.message));
    page.on("requestfailed", (q) => errores.push(`No cargó ${q.url().replace(servidor.url, "")}: ${q.failure()?.errorText ?? ""}`));
    await page.goto(servidor.url, { waitUntil: "load", timeout: 60_000 });
    await page.waitForTimeout(5000);
    const sinCanvas = (await page.$("canvas")) === null;
    // Lo que haría alguien en la pantalla de título.
    await page.mouse.click(640, 360).catch(() => {});
    await page.keyboard.press("Enter").catch(() => {});
    await page.keyboard.press("Space").catch(() => {});
    await page.waitForTimeout(1500);
    await page.keyboard.down("ArrowRight").catch(() => {});
    await page.waitForTimeout(800);
    await page.keyboard.up("ArrowRight").catch(() => {});
    await page.waitForTimeout(1500);
    const portada = path.join(dirJuego(id), "portada.png");
    await page.screenshot({ path: portada });
    const vacio = pantallaVacia(await miniatura(portada));
    const limpios = erroresDelJuego(errores);
    log(`Revisión: ${limpios.length} errores, ${sinCanvas ? "sin lienzo" : vacio ? "pantalla vacía" : "se dibuja"}.`);
    return { construyo: true, errores: limpios, vacio, sinCanvas };
  } finally {
    signal?.removeEventListener("abort", cerrar);
    await nav.close().catch(() => {});
    await servidor.cerrar();
  }
}

export interface PedidoTrabajoJuego {
  cambio?: string;
  arreglar?: boolean;
  motor?: MotorJuego;
}

/** Arma y revisa; si hay problemas, cuántos y cuáles para el agente. */
async function armarYRevisar(id: string, a: Ayudas): Promise<RevisionNavegador> {
  const c = await construirJuego(id);
  if (!c.ok) {
    a.log(`El armado falló:\n${c.error}`);
    return { construyo: false, errorConstruir: c.error, errores: [], vacio: true, sinCanvas: true };
  }
  return revisarEnNavegador(id, a.log, a.signal);
}

const revisionOk = (r: RevisionNavegador) => r.construyo && !r.errores.length && !r.vacio && !r.sinCanvas;

/**
 * Crear, cambiar o arreglar un juego (el trabajo de la cola). Toma la tarjeta para todo el trabajo, abre
 * el puente, corre el agente y, si la revisión ve fallas, le da hasta dos vueltas más para arreglarlas.
 */
/** Piezas que las pruebas reemplazan (un modelo falso, sin tarjeta ni Wan2GP). */
export interface PiezasJuego {
  motor?: MotorTexto;
  dibujar?: Dibujar;
  tarjeta?: (descripcion: string, a: Ayudas) => Promise<{ soltar(): void }>;
}

/** Tramo de la barra de avance que le toca a cada vuelta del agente. */
export function rangoDeVuelta(vuelta: number): [number, number] {
  return vuelta === 0 ? [0.04, 0.86] : [0.86 + (vuelta - 1) * 0.05, 0.9 + (vuelta - 1) * 0.05];
}

/** Estado en que queda el juego tras la última revisión. */
export function estadoFinalJuego(ok: boolean, jugable: boolean): MetaJuego["estado"] {
  return ok ? "listo" : jugable ? "con-problemas" : "fallido";
}

/** Lo primero que se le pide al agente: arreglar, cambiar lo que ya hay o hacer el juego entero. */
export function promptInicialJuego(meta: Pick<MetaJuego, "descripcion" | "estado">, cambio: string | undefined, problemas: string[]): string {
  // Un juego que nunca quedó jugable se vuelve a pedir entero (con lo nuevo que se agregó), no como cambio.
  const hayJuego = meta.estado === "listo" || meta.estado === "con-problemas";
  if (problemas.length) return promptAgente({ descripcion: meta.descripcion, problemas });
  if (hayJuego) return promptAgente({ descripcion: meta.descripcion, cambio });
  return promptAgente({ descripcion: cambio ? `${meta.descripcion}\n\n${cambio}` : meta.descripcion });
}

/** Cómo se dibuja una imagen del juego: Z-Image con Wan2GP, a PNG. */
function dibujarConZImage(id: string, a: Ayudas): Dibujar {
  return async (prompt, ancho, alto, signal) => {
    const corrida = path.join(dirJuego(id), "dibujos", `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    try {
      const [img] = await generarImagenes({
        instalacion: instalacionWan2gp(),
        ajustes: { model_type: "z_image", image_mode: 1, prompt, resolution: `${ancho}x${alto}`, batch_size: 1, seed: Math.floor(Math.random() * 2_147_483_647) },
        dirCorrida: corrida, signal, log: a.log, candadoTomado: true,
      });
      if (!img) throw new Error("Z-Image no devolvió imagen");
      if (path.extname(img).toLowerCase() === ".png") return await fs.readFile(img);
      const png = path.join(corrida, "dibujo.png");
      await correr(FFMPEG, ["-y", "-v", "error", "-i", img, "-frames:v", "1", png]);
      return await fs.readFile(png);
    } finally {
      await fs.rm(corrida, { recursive: true, force: true });
    }
  };
}

export async function trabajarJuego(id: string, pedido: PedidoTrabajoJuego, a: Ayudas, piezas: PiezasJuego = {}): Promise<{ estado: MetaJuego["estado"]; rondas: number; dibujos: number; textos: number }> {
  let meta = await leerJuego(id);
  const motor = pedido.motor ?? meta.motor;
  // Con modelo y dibujos de prueba sólo hace falta OpenGame.
  const falta = faltaParaJuegos(motor).filter((f) => f.instalable || !(piezas.motor && piezas.dibujar));
  if (falta.length) throw new Error(falta.map((f) => f.que).join("\n"));

  // Lo que hay que arreglar se mira antes de tomar la tarjeta (armar y revisar va en CPU).
  let problemas: string[] = [];
  if (pedido.arreglar) {
    await a.etapa("Revisando el juego en el navegador", 0.02);
    problemas = problemasParaAgente(await armarYRevisar(id, a));
    if (!problemas.length) {
      meta = { ...meta, estado: "listo", revision: { ok: true, errores: [], vacio: false, cuando: ahoraIso() }, actualizado: ahoraIso() };
      await guardarJuego(meta);
      return { estado: "listo", rondas: 0, dibujos: 0, textos: 0 };
    }
  }

  await a.etapa("Esperando la tarjeta gráfica", 0.02);
  const tarjeta = await (piezas.tarjeta ?? tomarTarjeta)(`juego ${id}`, a);
  const modelo = MOTORES_JUEGO[motor].modelo;
  const motorTexto = piezas.motor ?? motorLlama({ servidor: SERVIDOR_JUEGO, gguf: GGUF_JUEGO[motor], contexto: CONTEXTO, pensar: process.env.GEEPER_JUEGOS_PENSAR === "1", log: a.log });
  const dibujar: Dibujar = piezas.dibujar ?? dibujarConZImage(id, a);
  const puente = await abrirPuente({ motor: motorTexto, dibujar, modelo, log: a.log, signal: a.signal });
  let rondas = 0;
  try {
    const { sistema, casa } = await prepararCarpeta(id);
    let prompt = promptInicialJuego(meta, pedido.cambio, problemas);
    let revision: RevisionNavegador | null = null;
    for (let vuelta = 0; vuelta <= MAX_ARREGLOS; vuelta++) {
      rondas++;
      const [desde, hasta] = rangoDeVuelta(vuelta);
      if (vuelta > 0) await a.etapa(`Arreglando lo que falló (vuelta ${vuelta} de ${MAX_ARREGLOS})`, desde);
      const r = await correrAgente(id, prompt, { url: puente.url, modelo, sistema, casa, a, desde, hasta });
      if (r.tipo) meta = { ...meta, tipo: r.tipo };
      a.log(`El agente terminó (${r.ok ? "bien" : "con error"}, ${r.turnos ?? "?"} turnos, ${r.fallosHerramienta} herramientas fallaron).${r.texto ? `\n${r.texto.slice(0, 2000)}` : ""}`);
      await a.etapa("Probando el juego en el navegador", Math.min(0.97, hasta + 0.01));
      revision = await armarYRevisar(id, a);
      if (revisionOk(revision)) break;
      if (!revision.construyo && !existsSync(path.join(dirCodigo(id), "package.json"))) break; // no hay juego que arreglar
      prompt = promptAgente({ descripcion: meta.descripcion, problemas: problemasParaAgente(revision) });
    }
    function actualizarJuego(revision: RevisionNavegador | null) {
      const ok = !!revision && revisionOk(revision);
      const jugable = existsSync(path.join(dirCodigo(id), "dist", "index.html"));
      meta = {
        ...meta,
        motor,
        estado: estadoFinalJuego(ok, jugable),
        revision: revision ? { ok, errores: revision.construyo ? revision.errores : [`No se pudo armar: ${(revision.errorConstruir ?? "").slice(0, 300)}`], vacio: revision.vacio, cuando: ahoraIso() } : null,
        cambios: pedido.cambio ? [...meta.cambios, { texto: pedido.cambio, cuando: ahoraIso() }] : meta.cambios,
        actualizado: ahoraIso(),
      };
    }
    actualizarJuego(revision);
    await guardarJuego(meta);
    if (meta.estado === "fallido") throw new Error("El agente no llegó a dejar un juego que se pueda abrir. Prueba describiéndolo más simple o con el motor «Mejor resultado».");
    return { estado: meta.estado, rondas, dibujos: puente.cuentas.dibujos, textos: puente.cuentas.textos };
  } finally {
    await puente.cerrar().catch(() => {});
    tarjeta.soltar();
  }
}

// ── Archivos: jugar, descargar y grabaciones ─────────────────────────────────────────────────────

/** Ruta real de un archivo dentro de `dist/` o de la carpeta del juego, sin poder salir de ella. */
export async function archivoDeJuego(id: string, relativo: string, donde: "dist" | "juego"): Promise<string> {
  const base = await fs.realpath(donde === "dist" ? path.join(dirCodigo(id), "dist") : dirJuego(id));
  const ruta = await fs.realpath(path.resolve(base, relativo || "index.html"));
  if (ruta !== base && !ruta.startsWith(base + path.sep)) throw new Error("Ese archivo no es de este juego.");
  return ruta;
}

/** El juego armado en un .zip, para subirlo a itch.io o a cualquier página. */
export async function zipJuego(id: string): Promise<Buffer> {
  const { zipSync } = await import("fflate");
  const dist = path.join(dirCodigo(id), "dist");
  const archivos: Record<string, Uint8Array> = {};
  for (const e of await fs.readdir(dist, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const ruta = path.join(e.parentPath, e.name);
    archivos[path.relative(dist, ruta).split(path.sep).join("/")] = await fs.readFile(ruta);
  }
  if (!archivos["index.html"]) throw new Error("El juego todavía no está armado.");
  return Buffer.from(zipSync(archivos, { level: 6 }));
}

export const dirGrabaciones = (id: string) => path.join(dirJuego(id), "grabaciones");

export async function listarGrabaciones(id: string): Promise<{ nombre: string; bytes: number; cuando: string }[]> {
  const dir = dirGrabaciones(id);
  const nombres = (await fs.readdir(dir).catch(() => [] as string[])).filter((n) => /^partida-[\w-]+\.mp4$/.test(n));
  const filas = await Promise.all(nombres.map(async (n) => {
    const st = await fs.stat(path.join(dir, n));
    return { nombre: n, bytes: st.size, cuando: st.mtime.toISOString() };
  }));
  return filas.sort((a, b) => b.cuando.localeCompare(a.cuando));
}

/**
 * Pasa una partida grabada en el navegador (WebM de cuadro variable) a MP4 H.264 a 30 cuadros fijos, lista
 * para usarla en un video de Geeper o subirla a redes.
 */
export async function guardarGrabacion(id: string, webm: string): Promise<string> {
  const dir = dirGrabaciones(id);
  await fs.mkdir(dir, { recursive: true });
  const nombre = `partida-${ahoraIso().replace(/[:.]/g, "-")}.mp4`;
  const destino = path.join(dir, nombre);
  await correr(FFMPEG, [
    "-y", "-v", "error", "-i", webm,
    "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2:flags=lanczos,format=yuv420p",
    "-c:v", "libx264", "-preset", "medium", "-crf", "18",
    "-c:a", "aac", "-b:a", "160k",
    "-movflags", "+faststart", destino,
  ], { timeout: 30 * 60_000 });
  return nombre;
}

export async function borrarGrabacion(id: string, nombre: string): Promise<void> {
  if (!/^partida-[\w-]+\.mp4$/.test(nombre)) throw new Error("Esa grabación no existe.");
  await fs.rm(path.join(dirGrabaciones(id), nombre), { force: true });
}

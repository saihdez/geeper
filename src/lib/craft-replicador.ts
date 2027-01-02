/**
 * El replicador de Craft Anything al servicio de las webs: su paso «Estudiar» (abrir una web en un
 * navegador privado y capturarla) y su paso «Revisar» (comparar dos capturas), sin IA ni tarjeta. Geeper
 * habla con su servidor MCP (`craft-anything-cli mcp`) porque la web abierta vive mientras dura esa sesión:
 * cada comando suelto del CLI abre y cierra su propio navegador.
 *
 * Siempre en «sala limpia»: sólo lo que ve un visitante (capturas, textos visibles, medidas, colores y letras),
 * nunca el código de la página. Sólo servidor.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, symlinkSync, unlinkSync } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { asegurarPublica } from "./anuncios/marca";
import { cliEscritorio, prepararDatos } from "./craft-escritorio";
import { rutaChrome } from "./navegador";
import { SISTEMA } from "./plataforma";
import { ESTUDIO } from "./rutas";

const APP = "craft-anything";
const TIEMPO_HERRAMIENTA = 150_000;
/** Anchos de la captura: computadora y teléfono, como compara Craft Anything. */
export const ANCHOS = [1440, 390] as const;

export const craftInstalado = () => existsSync(cliEscritorio(APP));

/**
 * Craft Anything busca Chrome, Edge o Brave por su nombre en el PATH. En Linux y macOS casi nunca hay uno:
 * se le presta el Chromium de Playwright (o el de Hyperframes) con un enlace llamado `google-chrome` en una
 * carpeta propia. En Windows siempre está Edge.
 */
async function carpetaNavegador(): Promise<string | null> {
  if (SISTEMA === "windows") return null;
  let ruta: string | undefined;
  try {
    const pw = await import("playwright-core");
    const p = pw.chromium.executablePath();
    if (p && existsSync(p)) ruta = p;
  } catch {
    // Sin playwright-core (algunas instalaciones): queda el de Hyperframes.
  }
  ruta ??= rutaChrome();
  if (!ruta) return null;
  const dir = path.join(ESTUDIO, `${APP}-escritorio`, "navegador");
  const enlace = path.join(dir, "google-chrome");
  mkdirSync(dir, { recursive: true });
  try {
    unlinkSync(enlace);
  } catch {
    /* no había */
  }
  symlinkSync(ruta, enlace);
  return dir;
}

interface Respuesta { id?: number; result?: { content?: { type: string; text?: string }[]; isError?: boolean }; error?: { message?: string } }

/** Una sesión con el servidor MCP de Craft Anything: abrir, llamar herramientas y cerrar. */
class Sesion {
  private buf = "";
  private n = 0;
  private pendientes = new Map<number, (r: Respuesta) => void>();
  private salida = "";
  constructor(private hijo: ChildProcess) {
    hijo.stdout!.setEncoding("utf8");
    hijo.stdout!.on("data", (d: string) => {
      this.buf += d;
      for (let i = this.buf.indexOf("\n"); i >= 0; i = this.buf.indexOf("\n")) {
        const linea = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        if (!linea) continue;
        try {
          const m = JSON.parse(linea) as Respuesta;
          if (m.id != null) this.pendientes.get(m.id)?.(m);
          if (m.id != null) this.pendientes.delete(m.id);
        } catch {
          /* una línea que no es JSON-RPC (registro): se ignora */
        }
      }
    });
    hijo.stderr!.setEncoding("utf8");
    hijo.stderr!.on("data", (d: string) => { this.salida = (this.salida + d).slice(-2000); });
    hijo.on("exit", () => {
      for (const r of this.pendientes.values()) r({ error: { message: `Craft Anything se cerró. ${this.salida.trim().split("\n").at(-1) ?? ""}`.trim() } });
      this.pendientes.clear();
    });
  }

  private rpc(method: string, params: object, tiempo = TIEMPO_HERRAMIENTA): Promise<Respuesta> {
    const id = ++this.n;
    return new Promise((resolver) => {
      const reloj = setTimeout(() => {
        this.pendientes.delete(id);
        resolver({ error: { message: "Craft Anything tardó demasiado en responder." } });
      }, tiempo);
      this.pendientes.set(id, (r) => { clearTimeout(reloj); resolver(r); });
      this.hijo.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async iniciar(): Promise<void> {
    const r = await this.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "geeper", version: "1" } }, 30_000);
    if (r.error) throw new Error(r.error.message ?? "No se pudo hablar con Craft Anything.");
    this.hijo.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  }

  /** Llama una herramienta y devuelve su resultado (el JSON de Craft Anything) o lanza con su mensaje. */
  async llamar<T = Record<string, unknown>>(nombre: string, args: object, tiempo?: number): Promise<T> {
    const r = await this.rpc("tools/call", { name: nombre, arguments: args }, tiempo);
    if (r.error) throw new Error(r.error.message ?? "Craft Anything no pudo hacerlo.");
    const texto = r.result?.content?.find((c) => c.type === "text")?.text ?? "{}";
    let datos: { error?: { message?: string; code?: string }; result?: T };
    try {
      datos = JSON.parse(texto);
    } catch {
      throw new Error(texto.slice(0, 300));
    }
    if (datos.error || r.result?.isError) throw new Error(traducirError(datos.error?.code, datos.error?.message ?? texto.slice(0, 300)));
    return (datos.result ?? datos) as T;
  }

  /** Cierra el navegador y el servidor. Si no responde, se corta todo el grupo de procesos. */
  async cerrar(): Promise<void> {
    await this.rpc("tools/call", { name: "web_site_close", arguments: {} }, 10_000).catch(() => {});
    this.hijo.stdin!.end();
    const pid = this.hijo.pid;
    await new Promise((r) => setTimeout(r, 500));
    try {
      if (pid && SISTEMA !== "windows") process.kill(-pid, "SIGKILL");
      else this.hijo.kill();
    } catch {
      /* ya terminó */
    }
  }
}

function traducirError(codigo: string | undefined, mensaje: string): string {
  if (codigo === "engine_missing") return "Para mirar una web, Craft Anything necesita un navegador (Chrome, Edge o Brave) instalado.";
  if (/timed? ?out|timeout/i.test(mensaje)) return "La página tardó demasiado en cargar. Prueba otra vez o con otra dirección.";
  if (/net::|ERR_|resolve|refused|navigat/i.test(mensaje)) return "No se pudo abrir esa página: revisa que la dirección esté bien escrita y que abra en tu navegador.";
  return mensaje;
}

async function abrirSesion(): Promise<Sesion> {
  if (!craftInstalado()) throw new Error("Para partir de otra web hace falta Craft Anything: instálalo en Apps → Craft Anything.");
  const nav = await carpetaNavegador();
  const env: Record<string, string | undefined> = { ...process.env, ...prepararDatos(APP), ...(nav ? { PATH: `${nav}${path.delimiter}${process.env.PATH ?? ""}` } : {}) };
  // Heredadas de la AppImage de Geeper: otro programa las tomaría como propias.
  for (const v of ["APPIMAGE", "APPDIR", "ARGV0"]) delete env[v];
  // --allow-run: abrir la web corre sus scripts, y quien lo pide es la persona al pulsar el botón.
  const hijo = spawn(cliEscritorio(APP), ["--clean-room", "--allow-run", "mcp"], {
    env: env as NodeJS.ProcessEnv,
    cwd: os.tmpdir(),
    stdio: ["pipe", "pipe", "pipe"],
    detached: SISTEMA !== "windows",
    windowsHide: true,
  });
  const s = new Sesion(hijo);
  await new Promise<void>((resolver, rechazar) => {
    hijo.once("error", rechazar);
    hijo.once("spawn", () => resolver());
  });
  await s.iniciar();
  return s;
}

// Un navegador a la vez: dos capturas juntas se pisarían la página abierta.
let fila: Promise<unknown> = Promise.resolve();
function enFila<T>(fn: () => Promise<T>): Promise<T> {
  const turno = fila.then(fn, fn);
  fila = turno.catch(() => {});
  return turno;
}

/** Lo que dice Craft Anything de la página capturada (las partes que usa Geeper; ver webs/replica.ts). */
export interface ResultadoCaptura { carpeta: string; titulo: string; url: string }

/** Abre la dirección y la captura en `carpeta` (no debe existir): capture.json y una foto por ancho. */
export function capturarWeb(url: string, carpeta: string, o: { permitirLocal?: boolean } = {}): Promise<ResultadoCaptura> {
  return enFila(async () => {
    const u = new URL(url);
    if (!o.permitirLocal && process.env.GEEPER_REPLICAR_LOCAL !== "1") await asegurarPublica(u);
    else if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Sólo direcciones http o https");
    await fs.mkdir(path.dirname(carpeta), { recursive: true });
    const s = await abrirSesion();
    try {
      const abierta = await s.llamar<{ title?: string; url?: string }>("web_site_open", { url: u.href, width: ANCHOS[0], settle_ms: 2500, timeout_secs: 60 });
      // Una redirección a una dirección local o privada no se captura.
      if (abierta.url && !o.permitirLocal && process.env.GEEPER_REPLICAR_LOCAL !== "1") await asegurarPublica(new URL(abierta.url));
      await s.llamar("web_site_capture", { output_directory: carpeta, widths: [...ANCHOS], noise_pass: true, max_height: 9000, timeout_secs: 120 });
      return { carpeta, titulo: abierta.title ?? "", url: abierta.url ?? u.href };
    } finally {
      await s.cerrar();
    }
  });
}

export interface Parecido {
  ancho: number;
  /** 0..1: cuánto coincide la forma (bloques de color de 16 px). */
  forma: number;
  /** 0..1: cuánto coincide el detalle (bordes, textos, texturas). */
  detalle: number;
}

/** Sirve un HTML en 127.0.0.1 mientras dura `fn` (Craft Anything sólo abre direcciones http). */
async function servirHtml<T>(html: string, fn: (url: string) => Promise<T>): Promise<T> {
  const servidor = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(html);
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  const { port } = servidor.address() as { port: number };
  try {
    return await fn(`http://127.0.0.1:${port}/`);
  } finally {
    servidor.close();
  }
}

/**
 * El paso «Revisar» del replicador: captura `html` (la web de Geeper) a los mismos anchos y compara cada
 * foto con la de la original, dejando fuera lo que se mueve solo (carruseles, videos).
 */
export function compararConOriginal(html: string, original: string, carpeta: string): Promise<Parecido[]> {
  return servirHtml(html, async (url) => {
    await fs.rm(carpeta, { recursive: true, force: true });
    await capturarWeb(url, carpeta, { permitirLocal: true });
    return enFila(async () => {
      const s = await abrirSesion();
      try {
        const out: Parecido[] = [];
        for (const ancho of ANCHOS) {
          const antes = path.join(original, `screenshot-${ancho}.png`);
          const despues = path.join(carpeta, `screenshot-${ancho}.png`);
          if (!existsSync(antes) || !existsSync(despues)) continue;
          const ruido = path.join(original, `noise-${ancho}.png`);
          const r = await s.llamar<{ layout_similarity?: number; perceptual_similarity?: number }>("web_pixels_compare", {
            before: { path: antes },
            after: { path: despues },
            common_area: true,
            tolerance: 24,
            ...(existsSync(ruido) ? { ignore: { path: ruido } } : {}),
          }, 60_000);
          out.push({ ancho, forma: r.layout_similarity ?? 0, detalle: r.perceptual_similarity ?? 0 });
        }
        return out;
      } finally {
        await s.cerrar();
      }
    });
  });
}

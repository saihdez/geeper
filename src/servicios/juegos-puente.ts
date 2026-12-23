/**
 * Puente local para el agente de OpenGame: una API compatible con OpenAI en 127.0.0.1 que atiende
 *  - `/v1/chat/completions` (el agente, su clasificador, el diseño del juego y la música) con llama.cpp,
 *    que se abre con el primer pedido;
 *  - `/v1/images/generations` (personajes, fondos, escenarios) con Z-Image por Wan2GP.
 *
 * Los dos usan la tarjeta y no caben juntos en 16 GB: antes de dibujar se cierra llama.cpp, y se vuelve a
 * abrir con el siguiente pedido de texto. Atiende un pedido a la vez (OpenGame pide varios dibujos en
 * paralelo). Quien abre el puente ya tiene el candado de la tarjeta para todo el trabajo (juegos.ts).
 * Nada sale de la computadora: OpenGame sólo conoce esta dirección.
 */
import { argsMtp } from "./llama-local";
import { spawn, type ChildProcess } from "node:child_process";
import http from "node:http";
import path from "node:path";
import net from "node:net";

/** Quien responde texto: da la dirección de un servidor compatible con OpenAI ya listo, y lo cierra. */
export interface MotorTexto {
  base(signal?: AbortSignal): Promise<string>;
  cerrar(): Promise<void>;
}

/** Dibuja una imagen y devuelve el PNG. */
export type Dibujar = (prompt: string, ancho: number, alto: number, signal?: AbortSignal) => Promise<Buffer>;

export interface OpcionesPuente {
  motor: MotorTexto;
  dibujar: Dibujar;
  /** Nombre del modelo que se anuncia en /v1/models (OpenGame lo manda de vuelta; llama.cpp lo ignora). */
  modelo: string;
  log?: (linea: string) => void;
  signal?: AbortSignal;
}

export interface Puente {
  /** Base para OpenGame, con /v1 al final. */
  url: string;
  cuentas: { textos: number; dibujos: number; fallos: number };
  cerrar(): Promise<void>;
}

const MAX_CUERPO = 64 * 1024 ** 2;

/** Una cosa a la vez: el que llega espera a que termine el anterior (aunque haya fallado). */
function crearTurnos() {
  let cola: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const r = cola.then(fn, fn);
    cola = r.catch(() => {});
    return r;
  };
}

/** «1024x1024» o «1024*1024» → lados múltiplos de 64 entre 512 y 1536 (lo que Z-Image hace bien en 16 GB). */
export function medidas(size: unknown): { ancho: number; alto: number } {
  const m = /^(\d{2,5})\s*[x*×]\s*(\d{2,5})$/i.exec(String(size ?? "").trim());
  let ancho = m ? Number(m[1]) : 1024;
  let alto = m ? Number(m[2]) : 1024;
  const mayor = Math.max(ancho, alto);
  if (mayor > 1536) {
    ancho = (ancho * 1536) / mayor;
    alto = (alto * 1536) / mayor;
  }
  const ajustar = (n: number) => Math.min(1536, Math.max(512, Math.round(n / 64) * 64));
  return { ancho: ajustar(ancho), alto: ajustar(alto) };
}

function leerCuerpo(req: http.IncomingMessage): Promise<Buffer> {
  return new Promise((ok, mal) => {
    const partes: Buffer[] = [];
    let total = 0;
    req.on("data", (d: Buffer) => {
      total += d.length;
      if (total > MAX_CUERPO) {
        mal(new Error("pedido demasiado grande"));
        req.destroy();
        return;
      }
      partes.push(d);
    });
    req.on("end", () => ok(Buffer.concat(partes)));
    req.on("error", mal);
  });
}

function responderJson(res: http.ServerResponse, status: number, datos: unknown) {
  if (res.headersSent) return void res.end();
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(datos));
}

/** ¿Viene del agente en esta misma computadora? Sin Origin (no es un navegador) y a 127.0.0.1:<puerto> (función pura). */
export function pedidoLocal(cabeceras: http.IncomingHttpHeaders, puerto: number): boolean {
  if (cabeceras.origin !== undefined) return false;
  const host = (cabeceras.host ?? "").toLowerCase();
  return host === `127.0.0.1:${puerto}` || host === `localhost:${puerto}`;
}

/** Abre el puente en un puerto libre de 127.0.0.1. */
export async function abrirPuente(op: OpcionesPuente): Promise<Puente> {
  const turno = crearTurnos();
  const cuentas = { textos: 0, dibujos: 0, fallos: 0 };
  const log = op.log ?? (() => {});

  async function chat(req: http.IncomingMessage, res: http.ServerResponse) {
    const cuerpo = await leerCuerpo(req);
    const corte = new AbortController();
    const alCerrar = () => corte.abort();
    res.on("close", alCerrar);
    const senal = op.signal ? AbortSignal.any([op.signal, corte.signal]) : corte.signal;
    await turno(async () => {
      if (senal.aborted) return;
      const base = await op.motor.base(senal);
      const r = await fetch(`${base}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: new Uint8Array(cuerpo), signal: senal });
      cuentas.textos++;
      res.writeHead(r.status, { "content-type": r.headers.get("content-type") ?? "application/json", "cache-control": "no-cache" });
      if (!r.body) return void res.end();
      for await (const trozo of r.body as unknown as AsyncIterable<Uint8Array>) res.write(trozo);
      res.end();
    }).finally(() => res.off("close", alCerrar));
  }

  async function imagen(req: http.IncomingMessage, res: http.ServerResponse) {
    const j = JSON.parse((await leerCuerpo(req)).toString("utf8") || "{}") as { prompt?: unknown; size?: unknown };
    const prompt = typeof j.prompt === "string" ? j.prompt.trim() : "";
    if (!prompt) return responderJson(res, 400, { error: { message: "falta el prompt" } });
    const { ancho, alto } = medidas(j.size);
    const png = await turno(async () => {
      // La tarjeta no alcanza para los dos: el modelo de texto se cierra antes de dibujar.
      await op.motor.cerrar();
      log(`Dibujando (${ancho}x${alto}): ${prompt.slice(0, 160)}`);
      return op.dibujar(prompt, ancho, alto, op.signal);
    });
    cuentas.dibujos++;
    responderJson(res, 200, { created: Math.floor(Date.now() / 1000), data: [{ b64_json: png.toString("base64") }] });
  }

  let puerto = 0;
  const servidor = http.createServer((req, res) => {
    const ruta = (req.url ?? "").split("?")[0]!.replace(/\/+$/, "");
    // Sólo OpenGame (Node, sin Origin) y por esta misma dirección: una página web abierta en el navegador
    // (manda Origin) o un nombre que apunte a 127.0.0.1 (DNS rebinding) no puede usar la tarjeta.
    if (!pedidoLocal(req.headers, puerto)) return responderJson(res, 403, { error: { message: "sólo para OpenGame en esta computadora" } });
    const atender = async () => {
      if (req.method === "GET" && ruta === "/v1/models") return responderJson(res, 200, { object: "list", data: [{ id: op.modelo, object: "model", owned_by: "geeper" }] });
      if (req.method === "POST" && ruta === "/v1/chat/completions") return chat(req, res);
      if (req.method === "POST" && ruta === "/v1/images/generations") return imagen(req, res);
      return responderJson(res, 404, { error: { message: `no existe ${req.method} ${ruta}` } });
    };
    atender().catch((e: Error) => {
      if (e.name === "AbortError" || op.signal?.aborted) return void res.destroy();
      cuentas.fallos++;
      log(`Puente: ${req.method} ${ruta} falló: ${e.message}`);
      responderJson(res, 502, { error: { message: e.message } });
    });
  });
  // Pedidos largos: un dibujo con el modelo cargándose o una respuesta larga a ~10 tokens/s.
  servidor.requestTimeout = 0;
  servidor.headersTimeout = 0;
  servidor.keepAliveTimeout = 120_000;

  await new Promise<void>((ok, mal) => {
    servidor.once("error", mal);
    servidor.listen(0, "127.0.0.1", () => ok());
  });
  const { port } = servidor.address() as net.AddressInfo;
  puerto = port;
  return {
    url: `http://127.0.0.1:${port}/v1`,
    cuentas,
    async cerrar() {
      servidor.closeAllConnections();
      await new Promise<void>((ok) => servidor.close(() => ok()));
      await op.motor.cerrar();
    },
  };
}

// ── llama.cpp como motor de texto ────────────────────────────────────────────────────────────────

export interface OpcionesLlamaJuegos {
  servidor: string;
  gguf: string;
  contexto: number;
  /** Que el modelo razone antes de responder: mejor código, el doble de lento. */
  pensar: boolean;
  log?: (linea: string) => void;
}

/** Puerto libre de 127.0.0.1 (lo pide al sistema y lo suelta). */
export function puertoLibre(): Promise<number> {
  return new Promise((ok, mal) => {
    const s = net.createServer();
    s.once("error", mal);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => ok(port));
    });
  });
}

/**
 * Argumentos de llama-server para el agente: contexto largo con la caché en 8 bits (cabe el doble en la
 * misma memoria), FlashAttention, plantilla del modelo para las llamadas a herramientas (--jinja) y el
 * muestreo que recomienda Qwen para código sin razonamiento. OpenGame puede mandar su propia temperatura.
 */
export function argsLlamaJuegos(o: Pick<OpcionesLlamaJuegos, "gguf" | "contexto" | "pensar">, puerto: number): string[] {
  return [
    "-m", o.gguf,
    "--host", "127.0.0.1", "--port", String(puerto),
    "-fa", "on", "--jinja", "-c", String(o.contexto), "-np", "1",
    "--cache-type-k", "q8_0", "--cache-type-v", "q8_0",
    "--reasoning", o.pensar ? "on" : "off",
    "--temp", "0.7", "--top-p", "0.8", "--top-k", "20", "--min-p", "0",
    "--no-webui",
    // Los Qwen3.8 y Qwen4 de Unsloth traen las cabezas MTP: ~+50 % de velocidad en un agente que escribe horas.
    ...argsMtp(o.gguf),
    ...argsMoe(o.gguf),
  ];
}

/**
 * Qwen4 35B no cabe en 16 GB: sus expertos de 24 capas van a la RAM (sólo ~3B se usan por palabra) y la tabla
 * n-gram se lee del disco cuando hace falta. Es la receta de `llama atajos qwen4`; `GEEPER_JUEGOS_CPU_MOE` la ajusta.
 */
function argsMoe(gguf: string): string[] {
  if (!/qwen4/i.test(path.basename(gguf))) return [];
  return [
    "-ngl", "999", "--n-cpu-moe", process.env.GEEPER_JUEGOS_CPU_MOE ?? "24", "-ot", "per_layer_token_embd=CPU",
    "--load-mode", "mmap", "--lazy-mode", "on",
  ];
}

/** Cargar ~17 GB del disco y repartir capas entre la tarjeta y la RAM. */
const ESPERA_CARGA_MS = 8 * 60_000;

export function motorLlama(o: OpcionesLlamaJuegos): MotorTexto {
  let hijo: ChildProcess | null = null;
  let base: string | null = null;
  let abriendo: Promise<string> | null = null;
  let stderr = "";

  const vivo = () => !!hijo && hijo.exitCode === null && hijo.signalCode === null;

  async function abrir(signal?: AbortSignal): Promise<string> {
    const puerto = await puertoLibre();
    stderr = "";
    o.log?.(`Abriendo el modelo de texto (${o.gguf.split(/[\\/]/).pop()})…`);
    const h = spawn(o.servidor, argsLlamaJuegos(o, puerto), { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    hijo = h;
    h.stderr?.on("data", (d: Buffer) => (stderr = (stderr + d.toString()).slice(-4000)));
    let salida: string | null = null;
    h.once("error", (e) => (salida = e.message));
    h.once("exit", (c, s) => (salida = `salió con ${c ?? s}`));
    const url = `http://127.0.0.1:${puerto}`;
    const hasta = Date.now() + ESPERA_CARGA_MS;
    for (;;) {
      if (salida) throw new Error(`llama-server ${salida}: ${stderr.trim().split("\n").slice(-3).join(" | ")}`);
      if (signal?.aborted) throw signal.reason;
      if (Date.now() > hasta) {
        await cerrar();
        throw new Error("el modelo de texto no terminó de cargar a tiempo");
      }
      const listo = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) }).then((r) => r.ok, () => false);
      if (listo) break;
      await new Promise((r) => setTimeout(r, 1000));
    }
    o.log?.("Modelo de texto listo.");
    base = url;
    return url;
  }

  async function cerrar(): Promise<void> {
    const h = hijo;
    hijo = null;
    base = null;
    if (!h || h.exitCode !== null || h.signalCode !== null) return;
    const salio = new Promise<void>((ok) => h.once("exit", () => ok()));
    h.kill("SIGTERM");
    const forzar = setTimeout(() => h.kill("SIGKILL"), 10_000);
    await salio;
    clearTimeout(forzar);
  }

  return {
    async base(signal) {
      if (base && vivo()) return base;
      abriendo ??= abrir(signal).finally(() => (abriendo = null));
      return abriendo;
    },
    cerrar,
  };
}

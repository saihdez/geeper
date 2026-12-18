/**
 * Cambiar código con Nemotron o con un modelo de esta PC: Codex hace de agente (lee, edita y prueba dentro de la
 * copia, sin red) y este puente le traduce los pedidos al modelo elegido. Cada vuelta abre el suyo en 127.0.0.1,
 * con una clave propia, y lo cierra al terminar.
 *
 * Un modelo de esta PC tiene el candado de la tarjeta toda la vuelta: cargarlo en cada paso tardaría más que el paso.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import https from "node:https";
import type { AddressInfo } from "node:net";
import { abrirBasalt } from "../basalt-local";
import { tomarGpu } from "../gpu";
import { abrirLmStudio } from "../lmstudio-local";
import { abrirMagnitude, PREFIJO_MAGNITUDE } from "../magnitude-local";
import { claveNvidia, MODELOS_NEMOTRON, motivoHttp, URL_NIM } from "../nemotron";
import { conDiagnostico } from "./harness-apoyo";
import { aEventos, aHerramientas, aMensajes, leerRespuestaChat, noCabe, type PedidoResponses, type RespuestaChat } from "./puente-formato";
import { esModeloDeEstaPc } from "./texto";

/** Un paso con un modelo grande de esta PC puede tardar mucho; más que esto es que se colgó. */
const TOPE_PASO_MS = 45 * 60_000;
/** NVIDIA da unos 40 pedidos por minuto: ante «demasiados» o un tropiezo, se espera y se repite. */
const ESPERAS_MS = [5_000, 15_000, 30_000, 60_000];
/** Contexto con el que se cargan los modelos de esta PC (lo que admite basalt y cabe con Qwen4). */
const CONTEXTO_LOCAL = 64_000;

export interface MotorCodigo {
  /** Cuánto cabe en la charla con este modelo (tokens): Codex la resume antes de llegar. */
  contexto: number;
  /** Lo propio del modelo que va en cada pedido. */
  cuerpo: Record<string, unknown>;
  pedir(cuerpo: unknown, signal: AbortSignal): Promise<{ estado: number; texto: string }>;
  /** Las esperas entre intentos cuando el servicio está ocupado. */
  esperas?: number[];
  motivo?(estado: number): string;
  cerrar(): Promise<void>;
}

/** POST sin el tope de 5 minutos de `fetch`: un modelo de esta PC puede tardar más en empezar a responder. */
function enviar(url: string, cuerpo: unknown, signal: AbortSignal, cabeceras: Record<string, string> = {}): Promise<{ estado: number; texto: string }> {
  return new Promise((ok, mal) => {
    const datos = Buffer.from(JSON.stringify(cuerpo));
    const p = (url.startsWith("https:") ? https : http).request(
      url,
      { method: "POST", signal, headers: { "content-type": "application/json", "content-length": datos.length, ...cabeceras } },
      (r) => {
        const partes: Buffer[] = [];
        r.on("data", (d: Buffer) => partes.push(d));
        r.on("end", () => ok({ estado: r.statusCode ?? 0, texto: Buffer.concat(partes).toString("utf8") }));
        r.on("error", mal);
      },
    );
    p.on("error", mal);
    p.end(datos);
  });
}

function motorNemotron(id: string): MotorCodigo {
  const k = claveNvidia();
  if (!k) throw new Error("Falta la clave gratis de NVIDIA: conéctala en «Cuentas».");
  const m = MODELOS_NEMOTRON[id === "nemotron-lightning" ? "rapido" : "pensar"];
  return {
    contexto: id === "nemotron-ultra" ? 1_000_000 : 128_000,
    // En pedazos: una respuesta larga de una sola vez la corta el servicio de NVIDIA.
    cuerpo: { model: m.id, max_tokens: m.maxTokens, stream: true, stream_options: { include_usage: true }, ...(m.razonar ? {} : { chat_template_kwargs: { enable_thinking: false } }) },
    pedir: (cuerpo, signal) => enviar(URL_NIM, cuerpo, signal, { authorization: `Bearer ${k.clave}` }),
    esperas: ESPERAS_MS,
    motivo: motivoHttp,
    cerrar: async () => {},
  };
}

async function motorDeEstaPc(id: string, signal: AbortSignal, aviso: (t: string) => void): Promise<MotorCodigo> {
  let esperando = false;
  const candado = await tomarGpu("ShadyAI: cambiar un repo", {
    esperar: true, signal, soltarAlCancelar: false,
    alEsperar: () => { if (!esperando) aviso("La tarjeta de video está ocupada: empiezo cuando se libere."); esperando = true; },
  });
  if (!candado) throw new Error("La tarjeta de video está ocupada.");
  try {
    aviso("Cargando el modelo en esta PC. Mientras trabaja, la tarjeta de video queda ocupada.");
    const base = { temperature: 0.6, stream: false };
    if (id.startsWith("lms:")) {
      const clave = id.slice("lms:".length);
      const m = await abrirLmStudio(clave, CONTEXTO_LOCAL, signal);
      return { contexto: CONTEXTO_LOCAL, cuerpo: { ...base, model: clave }, pedir: (c, s) => m.pedir(c, s, TOPE_PASO_MS), cerrar: () => m.cerrar().finally(() => candado.liberar()) };
    }
    const m = id.startsWith(PREFIJO_MAGNITUDE) ? await abrirMagnitude(id.slice(PREFIJO_MAGNITUDE.length), signal) : await abrirBasalt(signal);
    if (!m) throw new Error("Magnitude no está instalado");
    return { contexto: CONTEXTO_LOCAL, cuerpo: { ...base, model: m.modelo }, pedir: (c, s) => enviar(m.url, c, s), cerrar: () => m.cerrar().finally(() => candado.liberar()) };
  } catch (e) {
    candado.liberar();
    if (signal.aborted) throw e;
    throw new Error(`No pude cargar ese modelo en esta PC: ${e instanceof Error ? e.message : String(e)}. Elige otro abajo para seguir.`);
  }
}

/** Deja listo el modelo elegido. `aviso` cuenta lo que se está esperando. */
export async function abrirMotorCodigo(id: string, signal: AbortSignal, aviso: (t: string) => void): Promise<MotorCodigo> {
  return esModeloDeEstaPc(id) ? conDiagnostico(await motorDeEstaPc(id, signal, aviso), aviso) : motorNemotron(id);
}

class ErrorModelo extends Error {
  constructor(mensaje: string, readonly codigo = "invalid_prompt") { super(mensaje); }
}

const dormir = (ms: number, signal: AbortSignal) => new Promise<void>((ok, mal) => {
  const reloj = setTimeout(ok, ms);
  signal.addEventListener("abort", () => { clearTimeout(reloj); mal(new Error("cancelado")); }, { once: true });
});

/** Un paso del agente: pide, repite si el servicio está ocupado y devuelve la respuesta ya leída. */
async function paso(motor: MotorCodigo, pedido: PedidoResponses, signal: AbortSignal): Promise<RespuestaChat> {
  const herramientas = aHerramientas(pedido);
  const cuerpo = { ...motor.cuerpo, messages: aMensajes(pedido), ...(herramientas.length ? { tools: herramientas, tool_choice: "auto" } : {}) };
  const esperas = motor.esperas ?? [1_000];
  let motivo = "";
  for (let i = 0; i <= esperas.length; i++) {
    if (i) await dormir(esperas[i - 1]!, signal);
    let r: { estado: number; texto: string };
    try {
      r = await motor.pedir(cuerpo, signal);
    } catch (e) {
      if (signal.aborted) throw e;
      motivo = "se cortó la conexión con el modelo";
      continue;
    }
    if (r.estado >= 400 || r.estado === 0) {
      if (noCabe(r.texto)) throw new ErrorModelo("La tarea ya no cabe en la memoria de este modelo.", "context_length_exceeded");
      motivo = motor.motivo?.(r.estado) ?? `el modelo respondió ${r.estado}`;
      if (r.estado === 429 || r.estado >= 500 || r.estado === 0) continue;
      break;
    }
    try {
      const leida = leerRespuestaChat(r.texto);
      if (leida.texto || leida.llamadas.length) return leida.entrada ? leida : { ...leida, entrada: Math.round(JSON.stringify(cuerpo).length / 4), salida: Math.round(r.texto.length / 4) };
      motivo = leida.cortada ? "la respuesta se cortó" : "el modelo respondió vacío";
    } catch (e) {
      const t = e instanceof Error ? e.message : String(e);
      if (noCabe(t)) throw new ErrorModelo("La tarea ya no cabe en la memoria de este modelo.", "context_length_exceeded");
      motivo = "no se entendió la respuesta del modelo";
    }
  }
  throw new ErrorModelo(`El modelo no pudo seguir: ${motivo}. Elige otro abajo para terminar la tarea, o prueba más tarde.`);
}

export interface Puente { url: string; clave: string; contexto: number; cerrar(): Promise<void> }

/** Abre el puente para una vuelta, con el modelo ya listo. `alUsar`: cuántos tokens ocupa la conversación tras cada paso. */
export async function abrirPuente(motor: MotorCodigo, alUsar?: (tokens: number) => void): Promise<Puente> {
  const clave = randomBytes(24).toString("hex");
  const esperado = Buffer.from(`Bearer ${clave}`);
  const fin = new AbortController();
  const servidor = http.createServer((req, res) => {
    const dado = Buffer.from(req.headers.authorization ?? "");
    if (dado.length !== esperado.length || !timingSafeEqual(dado, esperado)) return void res.writeHead(401).end();
    if (req.method !== "POST" || req.url !== "/v1/responses") return void res.writeHead(404).end("{}");
    const partes: Buffer[] = [];
    req.on("data", (d: Buffer) => partes.push(d));
    req.on("end", () => {
      const cortado = new AbortController();
      res.on("close", () => cortado.abort());
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
      const id = randomBytes(8).toString("hex");
      const mandar = (e: { type: string }) => void res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
      mandar({ type: "response.created", ...{ response: { id: `resp_${id}` } } });
      // Señal de vida mientras el modelo piensa.
      const latido = setInterval(() => res.write(": sigo\n\n"), 15_000);
      const signal = AbortSignal.any([fin.signal, cortado.signal, AbortSignal.timeout(TOPE_PASO_MS)]);
      Promise.resolve()
        .then(() => paso(motor, JSON.parse(Buffer.concat(partes).toString("utf8")) as PedidoResponses, signal))
        .then(
          (r) => { alUsar?.(r.entrada + r.salida); aEventos(r, id).forEach(mandar); },
          (e: unknown) => mandar({ type: "response.failed", ...{ response: { id: `resp_${id}`, error: { code: e instanceof ErrorModelo ? e.codigo : "invalid_prompt", message: e instanceof Error ? e.message : String(e) } } } }),
        )
        .finally(() => { clearInterval(latido); res.end(); });
    });
  });
  await new Promise<void>((ok, mal) => { servidor.once("error", mal); servidor.listen(0, "127.0.0.1", ok); });
  let cerrando: Promise<void> | null = null;
  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}/v1`,
    clave,
    contexto: motor.contexto,
    cerrar: () => (cerrando ??= (async () => {
      fin.abort();
      servidor.close();
      servidor.closeAllConnections();
      await motor.cerrar();
    })()),
  };
}

/** Los argumentos para que Codex hable con el puente. La clave va por una variable de entorno. */
export function argsPuente(p: Puente, modelo: string): string[] {
  const nombre = modelo.replace(/[^\w.-]/g, "-");
  return [
    "--model", nombre,
    "-c", 'model_provider="geeper"',
    "-c", `model_providers.geeper={name="Geeper",base_url="${p.url}",wire_api="responses",env_key="SHADY_PUENTE",request_max_retries=0,stream_max_retries=1,stream_idle_timeout_ms=${TOPE_PASO_MS}}`,
    "-c", `model_context_window=${p.contexto}`,
  ];
}

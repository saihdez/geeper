/**
 * Cambiar código con Nemotron o con un modelo de esta PC: Codex hace de agente (lee, edita y prueba dentro de la
 * copia, sin red) y este puente le traduce los pedidos al modelo elegido. Cada vuelta abre el suyo en 127.0.0.1,
 * con una clave propia, y lo cierra al terminar.
 *
 * Un modelo de esta PC tiene el candado de la tarjeta toda la vuelta: cargarlo en cada paso tardaría más que el paso.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import http from "node:http";
import { solicitarNvidia, falloNvidia, type RespuestaNvidia } from "./transporte-nvidia";
import { setTimeout as dormir } from "node:timers/promises";
import { enviar } from "@/lib/post-largo";
import type { AddressInfo } from "node:net";
import { abrirBasalt } from "../basalt-local";
import { tomarGpu } from "@/lib/gpu";
import { abrirLlama, DEEPSEEK_LIBRE, deepseekLibreDisponible, QWEN4_CODIGO, qwen4CodigoDisponible } from "../llama-local";
import { rutaDe } from "../modelos-ia";
import { abrirLmStudio } from "../lmstudio-local";
import { abrirMagnitude, PREFIJO_MAGNITUDE } from "../magnitude-local";
import { claveNvidia, MODELOS_NEMOTRON, motivoHttp } from "../nemotron";
import { conDiagnostico } from "./harness-apoyo";
import { aEventos, aHerramientas, aMensajes, aMensajesConVista, leerRespuestaChat, noCabe, type PedidoResponses, type RespuestaChat } from "./puente-formato";
import { esModeloDeEstaPc, sirveParaCodigo } from "./texto";

/** Un paso con un modelo grande de esta PC puede tardar mucho; más que esto es que se colgó. */
const TOPE_PASO_MS = 45 * 60_000;
/** NVIDIA da unos 40 pedidos por minuto: ante «demasiados» o un tropiezo, se espera y se repite. */
const ESPERAS_MS = [5_000, 15_000, 30_000, 60_000];
/** Contexto con el que se cargan los modelos de esta PC (lo que admite basalt y cabe con Qwen4). */
const CONTEXTO_LOCAL = 64_000;

export interface MotorCodigo {
  /** Cuánto cabe en la charla con este modelo (tokens): Codex la resume antes de llegar. */
  contexto: number;
  /** El asistente de los programas: usa las herramientas del programa en vez de la terminal, y ve sus capturas. */
  programas?: boolean;
  /** Lo propio del modelo que va en cada pedido. */
  cuerpo: Record<string, unknown>;
  pedir(cuerpo: unknown, signal: AbortSignal, intento?: number): Promise<RespuestaNvidia>;
  avisoNvidia?: (texto: string) => void;
  /** Las esperas entre intentos cuando el servicio está ocupado. */
  esperas?: number[];
  motivo?(estado: number): string;
  cerrar(): Promise<void>;
}

function motorNemotron(id: string, aviso: (texto: string) => void): MotorCodigo {
  const k = claveNvidia();
  if (!k) throw new Error("Falta la clave gratis de NVIDIA: conéctala en «Cuentas».");
  const m = id.startsWith("nvidia:")
    ? { id: id.slice(7), maxTokens: 8192, razonar: true }
    : MODELOS_NEMOTRON[id === "nemotron-lightning" ? "rapido" : "pensar"];
  return {
    contexto: id === "nemotron-ultra" ? 1_000_000 : 128_000,
    // En pedazos: una respuesta larga de una sola vez la corta el servicio de NVIDIA.
    cuerpo: { model: m.id, max_tokens: m.maxTokens, stream: true, stream_options: { include_usage: true }, ...(m.razonar ? {} : { chat_template_kwargs: { enable_thinking: false } }) },
    pedir: (cuerpo, signal, intento) => solicitarNvidia(cuerpo, k.clave, signal, undefined, intento),
    avisoNvidia: aviso,
    esperas: ESPERAS_MS,
    motivo: motivoHttp,
    cerrar: async () => {},
  };
}

async function motorDeEstaPc(id: string, signal: AbortSignal, aviso: (t: string) => void, trabajo: string): Promise<MotorCodigo> {
  let esperando = false;
  const candado = await tomarGpu(trabajo, {
    esperar: true, signal, soltarAlCancelar: false,
    alEsperar: () => { if (!esperando) aviso("La tarjeta de video está ocupada: empiezo cuando se libere."); esperando = true; },
  });
  if (!candado) throw new Error("La tarjeta de video está ocupada.");
  try {
    aviso("Cargando el modelo en esta PC. Mientras trabaja, la tarjeta de video queda ocupada.");
    const base = { temperature: 0.6, stream: false };
    if (id.startsWith("gguf:")) {
      const modelo = rutaDe(id, { ollama: "" }).gguf;
      if (!sirveParaCodigo(id) || !modelo || (modelo === DEEPSEEK_LIBRE && !deepseekLibreDisponible()) || (modelo === QWEN4_CODIGO && !qwen4CodigoDisponible())) {
        throw new Error("El modelo GGUF elegido no está disponible.");
      }
      const m = await abrirLlama(modelo, CONTEXTO_LOCAL, signal);
      return {
        contexto: CONTEXTO_LOCAL, cuerpo: { ...base, model: id.slice(5) },
        pedir: (c, s) => enviar(m.url, c, s),
        cerrar: () => m.cerrar().finally(() => candado.liberar()),
      };
    }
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
export async function abrirMotorCodigo(id: string, signal: AbortSignal, aviso: (t: string) => void, tarea?: string): Promise<MotorCodigo> {
  return esModeloDeEstaPc(id) ? conDiagnostico(await motorDeEstaPc(id, signal, aviso, tarea ? `ShadyAI: cambiar un repo #${tarea}` : "ShadyAI: cambiar un repo"), aviso) : motorNemotron(id, aviso);
}

/** Un modelo de esta PC que ve imágenes, para usar un programa mirándolo. */
export const abrirMotorProgramas = async (id: string, signal: AbortSignal, aviso: (t: string) => void, nombre: string): Promise<MotorCodigo> =>
  ({ ...(await motorDeEstaPc(id, signal, aviso, `Asistente de ${nombre}`)), programas: true });

class ErrorModelo extends Error {
  constructor(mensaje: string, readonly codigo = "invalid_prompt") { super(mensaje); }
}

function argumentosCompletos(texto: string) {
  try {
    const valor = JSON.parse(texto);
    return !!valor && typeof valor === "object" && !Array.isArray(valor);
  } catch { return false; }
}

const NO_CABE = "La tarea ya no cabe en la memoria de este modelo.";

/** Qué hacer tras un intento: entregar la respuesta, o reintentar / parar con su motivo. */
type Veredicto = { listo: RespuestaChat } | { motivo: string; sigue: boolean; corte?: boolean; pausa?: number };

/** Pide una vez, avisando si NVIDIA tarda; un corte de conexión vuelve como `fallo` (salvo que se haya cancelado). */
async function pedirUnaVez(motor: MotorCodigo, cuerpo: Record<string, unknown>, signal: AbortSignal, i: number): Promise<{ r: RespuestaNvidia } | { fallo: string; mudo: boolean }> {
  const aviso = motor.avisoNvidia;
  const demora = aviso && setTimeout(() => aviso("NVIDIA sigue sin completar este paso. Sigo esperando la respuesta del modelo."), 45_000);
  try {
    const r = await motor.pedir(cuerpo, signal, i);
    signal.throwIfAborted();
    return { r };
  } catch (e) {
    if (signal.aborted) throw e;
    return { fallo: aviso ? falloNvidia(e) : "se cortó la conexión con el modelo", mudo: !!aviso && (e as NodeJS.ErrnoException | undefined)?.code === "ESPERA_NIM" };
  } finally {
    clearTimeout(demora);
  }
}

/** El servicio respondió con error: se reintenta si es pasajero (ocupado, límite, 5xx) y no pide esperar más de 2 min. */
function veredictoEstado(motor: MotorCodigo, r: RespuestaNvidia): Veredicto {
  if (noCabe(r.texto)) throw new ErrorModelo(NO_CABE, "context_length_exceeded");
  const motivo = motor.motivo?.(r.estado) ?? `el modelo respondió ${r.estado}`;
  if (!([408, 429, 0].includes(r.estado) || r.estado >= 500)) return { motivo, sigue: false };
  const pausa = r.esperaMs ?? 0;
  return { motivo, sigue: pausa <= 120_000, pausa };
}

/** El servicio respondió bien: se entrega si trae texto o llamadas completas; si vino cortada o vacía, se reintenta. */
function veredictoRespuesta(motor: MotorCodigo, r: RespuestaNvidia, cuerpo: Record<string, unknown>): Veredicto {
  let leida: RespuestaChat;
  try {
    leida = leerRespuestaChat(r.texto);
  } catch (e) {
    if (noCabe(e instanceof Error ? e.message : String(e))) throw new ErrorModelo(NO_CABE, "context_length_exceeded");
    return { motivo: "no se entendió la respuesta del modelo", sigue: true, corte: true };
  }
  const nvidia = !!motor.avisoNvidia;
  if (nvidia && leida.limiteSalida) return { motivo: "se alcanzó el límite de salida del modelo. Pide una respuesta más corta", sigue: false };
  if (nvidia && (leida.cortada || leida.llamadas.some(c => !argumentosCompletos(c.argumentos)))) return { motivo: "la respuesta quedó incompleta", sigue: true, corte: true };
  if (leida.texto || leida.llamadas.length) return { listo: leida.entrada ? leida : { ...leida, entrada: Math.round(JSON.stringify(cuerpo).length / 4), salida: Math.round(r.texto.length / 4) } };
  return { motivo: leida.cortada ? "la respuesta se cortó" : "el modelo respondió vacío", sigue: true };
}

function veredicto(motor: MotorCodigo, intento: { r: RespuestaNvidia } | { fallo: string }, cuerpo: Record<string, unknown>): Veredicto {
  if ("fallo" in intento) return { motivo: intento.fallo, sigue: true, corte: true };
  const { r } = intento;
  return r.estado >= 400 || r.estado === 0 ? veredictoEstado(motor, r) : veredictoRespuesta(motor, r, cuerpo);
}

/** Un paso del agente: pide, repite si el servicio está ocupado y devuelve la respuesta ya leída. */
async function paso(motor: MotorCodigo, pedido: PedidoResponses, signal: AbortSignal): Promise<RespuestaChat> {
  const herramientas = aHerramientas(pedido, motor.programas);
  const cuerpo = { ...motor.cuerpo, messages: motor.programas ? aMensajesConVista(pedido) : aMensajes(pedido), ...(herramientas.length ? { tools: herramientas, tool_choice: "auto" } : {}) };
  const esperas = motor.esperas ?? [1_000];
  let motivo = "";
  let cortes = 0;
  let sinRespuesta = 0;
  let pausa = 0;
  // Cada paso empieza con streaming. Tras un corte se alterna con una respuesta JSON
  // del mismo modelo. Ningún fragmento se entrega a Codex hasta completar el paso.
  const sinFlujo: Record<string, unknown> = { ...cuerpo, stream: false };
  delete sinFlujo.stream_options;
  for (let i = 0; i <= esperas.length; i++) {
    signal.throwIfAborted();
    const alternar = !!motor.avisoNvidia && cortes % 2 === 1;
    if (i) {
      const ms = Math.max(pausa, esperas[i - 1]!);
      motor.avisoNvidia?.(`NVIDIA · ${motivo}. Reintento ${i} de ${esperas.length} en ${Math.ceil(ms / 1000)} s${alternar ? " con respuesta completa" : ""}.`);
      await dormir(ms, undefined, { signal });
    }
    const intento = await pedirUnaVez(motor, alternar ? sinFlujo : cuerpo, signal, i);
    const v = veredicto(motor, intento, cuerpo);
    if ("listo" in v) return v.listo;
    motivo = v.motivo;
    pausa = v.pausa ?? 0;
    // Cada espera sin cabeceras ya costó tres minutos. Prueba el formato alternativo una vez.
    if ("mudo" in intento && intento.mudo && ++sinRespuesta >= 2) break;
    if (v.corte) cortes++;
    if (!v.sigue) break;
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

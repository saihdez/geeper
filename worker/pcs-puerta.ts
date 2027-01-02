/**
 * La puerta de «Computadoras» (docs/PLAN-COMPUTADORAS.md): por aquí entran las otras PC del equipo para preguntar cómo
 * está ésta y mandarle un trabajo. Escucha sólo en 127.0.0.1; Tailscale la publica en la red privada.
 *
 * - Sin firma sólo se contesta quién es (`hola`) y se acepta unirse con el código. Todo lo demás va firmado.
 * - No pasa nada al motor ni a la base: sólo estas rutas, y sólo los trabajos de REPARTIBLES.
 * - Un trabajo ajeno a la vez, en su propio proceso, con una carpeta y una base de usar y tirar (pcs-taller.ts). Si quien
 *   lo mandó deja de preguntar, se corta.
 */
import { fork, type ChildProcess } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { z } from "zod";
import { existe, sha256Archivo } from "@/lib/archivos";
import { db } from "@/lib/db";
import { espacioLibre } from "@/lib/espacio";
import { Encargo, firmaMotor, firmarRespuesta, grupoDe, PROTOCOLO, puertoPcs, REPARTIBLES, ResultadoEncargo, revisarFirma, sha256, Vistos, type ArchivoAjeno, type AvanceEncargo, type Ficha, type Hola } from "@/lib/pcs";
import { SISTEMA } from "@/lib/plataforma";
import { correr } from "@/lib/proceso";
import { dirDatos } from "@/lib/rutas";
import { leerNvidia } from "@/lib/uso-equipo";
import { correrHf } from "@/lib/hyperframes";
import { dirTaller, leerEquipo, nombreDeEstaPc, usarCodigo, type Equipo } from "@/servicios/pcs/disco";
import { dejarEntrar, Entrega, Pedido, recibirClave } from "./pcs-juntar";

/** Sin noticias de quien mandó el trabajo por este rato, se corta: se apagó o lo canceló. */
const SIN_DUENO_MS = 3 * 60_000;
/** Lo recibido se guarda por si el mismo video vuelve: hasta aquí. */
const MAX_GUARDADO = 10e9;
const MAX_JSON = 25_000_000;
const MAX_LINEAS = 20_000;

class No extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); }
}

interface EnMarcha {
  encargo: Encargo;
  de: string;
  dir: string;
  estado: AvanceEncargo["estado"];
  etapa: string;
  progreso: number;
  lineas: string[];
  error: string | null;
  resultado: ResultadoEncargo | null;
  visto: number;
  hijo: ChildProcess | null;
}

let actual: EnMarcha | null = null;
/** ¿Esta PC está haciendo un trabajo de otra? */
export const ayudando = () => actual?.estado === "corriendo" || actual?.estado === "recibiendo";

const dirArchivos = () => path.join(dirTaller(), "archivos");
const guardado = (sha: string) => path.join(dirArchivos(), sha);

/** Lo que esta PC dice de sí misma que no cambia mientras está encendida. */
let tarjeta: Promise<Ficha["tarjeta"]> | null = null;
/** Se pregunta una vez, al abrir la puerta: con un trabajo en la tarjeta, nvidia-smi puede hacerlo fallar en WSL. */
function miTarjeta(): Promise<Ficha["tarjeta"]> {
  tarjeta ??= SISTEMA === "mac"
    ? Promise.resolve({ nombre: os.cpus()[0]?.model ?? "Mac", nvidia: false })
    : correr("nvidia-smi", ["--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu", "--format=csv,noheader,nounits"], { permitirFallo: true, timeout: 15_000, signal: null })
        .then((r) => { const t = leerNvidia(r.stdout); return t.nombre ? { nombre: t.nombre, nvidia: true } : null; }, () => null);
  return tarjeta;
}

let navegador = { listo: false, mirado: 0 };
/** Sin el navegador que dibuja los cuadros (recién instalada, «Preparar el estudio» a medias) no puede terminar videos. */
async function puede(): Promise<string[]> {
  if (!navegador.listo && Date.now() - navegador.mirado > 60_000) {
    const r = await correrHf(["browser", "path"], { permitirFallo: true, timeout: 30_000, signal: null }).catch(() => null);
    const ruta = r?.codigo === 0 ? r.stdout.trim().split("\n").pop() : "";
    navegador = { listo: !!ruta && (await existe(ruta)), mirado: Date.now() };
  }
  return navegador.listo ? [...REPARTIBLES] : [];
}

async function ficha(e: Equipo): Promise<Ficha> {
  // Publicar y bajar modelos son sólo red: no la ocupan.
  const propios = await db.trabajo.count({ where: { motor: { notIn: ["red", "descargas"] }, OR: [{ estado: "corriendo" }, { estado: "pendiente", OR: [{ noAntesDe: null }, { noAntesDe: { lte: new Date() } }] }] } });
  return {
    id: e.id, nombre: nombreDeEstaPc(), motor: firmaMotor(), sistema: SISTEMA, nucleos: Math.max(1, os.cpus().length), memoria: os.totalmem(),
    tarjeta: await miTarjeta(), discoLibre: await espacioLibre(dirDatos()).then((d) => d.libre, () => null),
    ayuda: e.ayudar, ocupada: propios > 0 || ayudando(), puede: await puede(),
  };
}

// ---------- El trabajo de otra PC ----------

const todos = (x: Encargo): ArchivoAjeno[] => [...x.archivos, ...(x.logo ? [x.logo] : [])];

async function faltantes(x: Encargo): Promise<string[]> {
  const faltan = new Set<string>();
  for (const a of todos(x)) if (!(await existe(guardado(a.sha)))) faltan.add(a.sha);
  return [...faltan];
}

function cortar(t: EnMarcha): void {
  const h = t.hijo;
  if (!h || h.exitCode !== null || h.signalCode !== null) return;
  if (h.connected) h.send("parar");
  // Lo mismo que tiene un trabajo propio al apagar (worker/sistema.ts).
  setTimeout(() => h.kill("SIGKILL"), 12_000).unref();
}

async function terminarConEl(t: EnMarcha): Promise<void> {
  cortar(t);
  if (t.hijo && t.hijo.exitCode === null && t.hijo.signalCode === null) await new Promise((ok) => t.hijo!.once("exit", ok));
  if (actual === t) actual = null;
  await fs.rm(t.dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  await podar().catch(() => undefined);
}

/** Borra lo recibido hace más tiempo hasta quedar bajo el tope. */
async function podar(): Promise<void> {
  const lista = await Promise.all((await fs.readdir(dirArchivos()).catch(() => [])).map(async (n) => { const s = await fs.stat(guardado(n)); return { n, bytes: s.size, usado: s.mtimeMs }; }));
  let total = lista.reduce((s, x) => s + x.bytes, 0);
  for (const x of lista.sort((a, b) => a.usado - b.usado)) {
    if (total <= MAX_GUARDADO) break;
    await fs.rm(guardado(x.n), { force: true });
    total -= x.bytes;
  }
}

async function recibirEncargo(e: Equipo, de: string, x: Encargo): Promise<string[]> {
  if (!e.ayudar) throw new No(409, "Esta computadora no está ayudando ahora");
  if (x.motor !== firmaMotor()) throw new No(409, "Las dos computadoras tienen que tener la misma versión de Geeper");
  if (actual || (await ficha(e)).ocupada) throw new No(409, "Esta computadora está ocupada");
  actual = { encargo: x, de, dir: path.join(dirTaller(), "trabajos", x.id), estado: "recibiendo", etapa: "", progreso: 0, lineas: [], error: null, resultado: null, visto: Date.now(), hijo: null };
  return faltantes(x);
}

async function recibirArchivo(req: http.IncomingMessage, t: EnMarcha, sha: string): Promise<void> {
  const a = todos(t.encargo).find((x) => x.sha === sha);
  if (!a || t.estado !== "recibiendo") throw new No(404, "No se pidió ese archivo");
  const tmp = `${guardado(sha)}.${process.pid}.tmp`;
  await fs.mkdir(dirArchivos(), { recursive: true });
  try {
    let bytes = 0;
    await pipeline(req, async function* (partes: AsyncIterable<Buffer>) {
      for await (const p of partes) {
        bytes += p.length;
        t.visto = Date.now();
        if (bytes > a.bytes) throw new No(400, "El archivo es más grande de lo que se dijo");
        yield p;
      }
    }, createWriteStream(tmp));
    if ((await sha256Archivo(tmp)) !== sha) throw new No(400, "El archivo llegó incompleto");
    await fs.rename(tmp, guardado(sha));
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

/** Arma la carpeta del trabajo y lo lanza en su propio proceso, con su base y sus datos: nunca ve los de esta PC. */
async function empezar(t: EnMarcha): Promise<void> {
  if (t.estado !== "recibiendo") throw new No(409, "Ese trabajo ya empezó");
  if ((await faltantes(t.encargo)).length) throw new No(409, "Faltan archivos");
  const ahora = new Date();
  await fs.rm(t.dir, { recursive: true, force: true });
  for (const a of todos(t.encargo)) {
    const destino = path.join(t.dir, "recibido", ...a.ruta.split("/"));
    await fs.mkdir(path.dirname(destino), { recursive: true });
    await fs.utimes(guardado(a.sha), ahora, ahora);
    await fs.link(guardado(a.sha), destino).catch(() => fs.copyFile(guardado(a.sha), destino));
  }
  // Las tablas, tal como están aquí: la base de usar y tirar nace igual y no hace falta el programa de Prisma.
  const esquema = await db.$queryRawUnsafe<{ sql: string }[]>("SELECT sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY type = 'table' DESC");
  await fs.writeFile(path.join(t.dir, "encargo.json"), JSON.stringify({ encargo: t.encargo, esquema: esquema.map((x) => x.sql) }));
  const hijo = fork(process.argv[1]!, ["--taller", t.dir], {
    execArgv: process.execArgv, stdio: ["ignore", "ignore", "pipe", "ipc"], windowsHide: true,
    env: { ...process.env, GEEPER_DATA: path.join(t.dir, "datos"), GEEPER_DB: path.join(t.dir, "base.db") },
  });
  t.hijo = hijo;
  t.estado = "corriendo";
  let fallo = "";
  hijo.stderr?.on("data", (d: Buffer) => (fallo = (fallo + d.toString()).slice(-4000)));
  hijo.on("message", (m) => {
    const x = m as { linea?: string; etapa?: string; progreso?: number; resultado?: unknown; error?: string };
    if (typeof x.linea === "string" && t.lineas.length < MAX_LINEAS) t.lineas.push(x.linea.slice(0, 20_000));
    if (typeof x.etapa === "string") { t.etapa = x.etapa.slice(0, 500); t.progreso = Math.min(1, Math.max(0, x.progreso ?? 0)); }
    if (x.resultado) t.resultado = ResultadoEncargo.parse(x.resultado);
    if (typeof x.error === "string") t.error = x.error.slice(0, 8000);
  });
  const acabar = (motivo: string) => {
    if (t.estado !== "corriendo") return;
    t.estado = t.resultado ? "hecho" : "fallido";
    if (!t.resultado) t.error ??= motivo;
  };
  hijo.on("error", (x) => acabar(x.message));
  hijo.on("exit", (codigo) => acabar(`El trabajo se cortó (${codigo ?? "sin código"}). ${fallo}`.trim()));
}

// ---------- Pedidos ----------

async function leerJson(req: http.IncomingMessage, huella: string | null, max = MAX_JSON): Promise<unknown> {
  const partes: Buffer[] = [];
  let bytes = 0;
  for await (const p of req as AsyncIterable<Buffer>) {
    bytes += p.length;
    if (bytes > max) throw new No(413, "Demasiado largo");
    partes.push(p);
  }
  const todo = Buffer.concat(partes);
  if (huella !== null && sha256(todo) !== huella) throw new No(401, "Firma no válida");
  try {
    return todo.length ? JSON.parse(todo.toString("utf8")) : null;
  } catch {
    throw new No(400, "No se entiende");
  }
}

const TRABAJO = /^\/pcs\/v1\/trabajos\/([\w-]{1,64})(?:\/(empezar|salidas)(?:\/(\d{1,4}))?)?$/;

/** Lo firmado. Devuelve la respuesta, o un archivo para mandar. */
async function atender(req: http.IncomingMessage, e: Equipo, de: string, huella: string): Promise<{ json: unknown } | { archivo: string; sha: string; bytes: number }> {
  const url = new URL(req.url ?? "/", "http://pcs");
  const que = `${req.method} ${url.pathname}`;
  if (que === "GET /pcs/v1/ficha") return { json: await ficha(e) };
  if (que === "POST /pcs/v1/trabajos") {
    const x = Encargo.safeParse(await leerJson(req, huella));
    if (!x.success) throw new No(400, "No se entiende el trabajo");
    return { json: { faltan: await recibirEncargo(e, de, x.data) } };
  }
  const sha = /^PUT \/pcs\/v1\/archivos\/([a-f0-9]{64})$/.exec(que)?.[1];
  const m = TRABAJO.exec(url.pathname);
  const t = actual;
  if (!t || t.de !== de || (m && m[1] !== t.encargo.id)) throw new No(404, "Ese trabajo no está aquí");
  t.visto = Date.now();
  if (sha) {
    if (sha !== huella) throw new No(401, "Firma no válida");
    await recibirArchivo(req, t, sha);
    return { json: { ok: true } };
  }
  if (!m) throw new No(404, "No existe");
  if (req.method === "POST" && m[2] === "empezar") {
    await empezar(t);
    return { json: { ok: true } };
  }
  if (req.method === "DELETE" && !m[2]) {
    void terminarConEl(t);
    return { json: { ok: true } };
  }
  if (req.method === "GET" && !m[2]) {
    const desde = Math.max(0, Number(url.searchParams.get("desde")) || 0);
    const lineas = t.lineas.slice(desde, desde + 500);
    return { json: { estado: t.estado, etapa: t.etapa, progreso: t.progreso, lineas, hasta: desde + lineas.length, error: t.error } satisfies AvanceEncargo };
  }
  if (req.method === "GET" && m[2] === "salidas" && t.resultado) {
    if (m[3] === undefined) return { json: t.resultado };
    const a = t.resultado.archivos[Number(m[3])];
    if (a) return { archivo: path.join(t.dir, "salida", ...a.ruta.split("/")), sha: a.sha, bytes: a.bytes };
  }
  throw new No(404, "No existe");
}

const Union = z.object({ codigo: z.string().max(40) });

function crearServidor(avisar: (m: string) => void): http.Server {
  const vistos = new Vistos();
  return http.createServer((req, res) => {
    const contestar = (estado: number, datos: unknown, firma?: { clave: string; nonce: string }) => {
      const cuerpo = Buffer.from(JSON.stringify(datos));
      res.writeHead(estado, { "content-type": "application/json", "content-length": cuerpo.length, ...(firma && { "x-geeper-prueba": firmarRespuesta(firma.clave, firma.nonce, estado, sha256(cuerpo)) }) }).end(cuerpo);
    };
    void (async () => {
      const e = leerEquipo();
      // Un navegador siempre manda alguna de éstas: aquí sólo hablan otros Geeper.
      if (!e || req.headers.origin !== undefined || req.headers["sec-fetch-site"] !== undefined) return contestar(403, { error: "No permitido" });
      const ruta = req.url ?? "/";
      if (req.method === "GET" && ruta === "/pcs/v1/hola") return contestar(200, { geeper: true, protocolo: PROTOCOLO, id: e.id, nombre: nombreDeEstaPc(), grupo: grupoDe(e.clave), sola: e.conocidas.length === 0 } satisfies Hola);
      if (req.method === "POST" && ruta === "/pcs/v1/unirse") {
        const u = Union.safeParse(await leerJson(req, null, 1000).catch(() => null));
        if (!u.success || !usarCodigo(u.data.codigo)) return contestar(403, { error: "El código no es correcto o ya venció" });
        avisar("Computadoras: se unió otra al equipo");
        return contestar(200, { clave: e.clave });
      }
      if (req.method === "POST" && ruta === "/pcs/v1/juntar") {
        const p = Pedido.safeParse(await leerJson(req, null, 1000).catch(() => null));
        const entro = p.success && (await dejarEntrar(req, e, p.data, avisar).catch(() => false));
        return entro ? contestar(200, { ok: true }) : contestar(403, { error: "No permitido" });
      }
      if (req.method === "POST" && ruta === "/pcs/v1/clave") {
        const x = Entrega.safeParse(await leerJson(req, null, 1000).catch(() => null));
        return x.success && recibirClave(x.data) ? contestar(200, { ok: true }) : contestar(403, { error: "No permitido" });
      }
      const f = revisarFirma(req.headers, { metodo: req.method ?? "", ruta, yo: e.id, clave: e.clave, ahora: Date.now(), vistos });
      if ("motivo" in f) return contestar(401, { error: f.motivo === "hora" ? "La hora de las dos computadoras no coincide" : "Firma no válida" });
      const firma = { clave: e.clave, nonce: f.nonce };
      try {
        const r = await atender(req, e, f.de, f.cuerpo);
        if ("json" in r) return contestar(200, r.json, firma);
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": r.bytes, "x-geeper-prueba": firmarRespuesta(e.clave, f.nonce, 200, r.sha) });
        await pipeline(createReadStream(r.archivo), res);
      } catch (x) {
        if (res.headersSent) return void res.destroy();
        if (!(x instanceof No)) avisar(`Computadoras: ${x instanceof Error ? x.message : String(x)}`);
        contestar(x instanceof No ? x.estado : 500, { error: x instanceof No ? x.message : "Algo salió mal en la otra computadora" }, firma);
      }
    })().catch(() => res.destroy());
  });
}

// ---------- Abrir y cerrar ----------

let servidor: http.Server | null = null;
let avisado = false;

let vigilando: Promise<void> | null = null;

/** Abre o cierra la puerta según esté activado «Computadoras». Se llama cada pocos segundos; nunca corre dos a la vez. */
export function vigilarPuerta(avisar: (m: string) => void): Promise<void> {
  vigilando ??= vigilar(avisar).finally(() => (vigilando = null));
  return vigilando;
}

async function vigilar(avisar: (m: string) => void): Promise<void> {
  const activa = leerEquipo() !== null;
  if (actual && Date.now() - actual.visto > SIN_DUENO_MS) {
    avisar(`Computadoras: nadie preguntó más por ${actual.encargo.id}; se corta`);
    await terminarConEl(actual);
  }
  if (!activa && servidor) await cerrarPuerta();
  if (!activa || servidor) return;
  // Lo que quedó de un worker que se cortó a mitad: nadie va a volver por eso.
  await fs.rm(path.join(dirTaller(), "trabajos"), { recursive: true, force: true }).catch(() => undefined);
  void miTarjeta();
  void puede();
  const s = crearServidor(avisar);
  // Un video grande tarda más que los 5 min que Node deja por pedido.
  s.requestTimeout = 0;
  await new Promise<void>((ok) => {
    s.once("error", (x) => {
      if (!avisado) avisar(`Computadoras: no se pudo abrir la puerta (${x.message}); se sigue probando`);
      avisado = true;
      ok();
    });
    s.listen(puertoPcs(), "127.0.0.1", () => {
      servidor = s;
      avisado = false;
      avisar(`Computadoras: puerta abierta en 127.0.0.1:${puertoPcs()}`);
      ok();
    });
  });
}

/** Cierra la puerta y corta lo que se esté haciendo para otra. */
export async function cerrarPuerta(): Promise<void> {
  const s = servidor;
  servidor = null;
  s?.close();
  s?.closeAllConnections();
  if (actual) await terminarConEl(actual);
}

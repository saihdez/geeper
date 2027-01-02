/** Cómo una PC le habla a otra de su equipo: pedidos firmados por la red privada (src/lib/pcs.ts). */
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { sha256Archivo } from "@/lib/archivos";
import { cabecerasFirma, firmarRespuesta, igual, puertoPcs, sha256 } from "@/lib/pcs";
import { estadoTailscale, type EquipoTailscale } from "@/lib/tailscale";
import type { Equipo } from "./disco";

/** Dónde escucha una PC. Se entra por la IP y el nombre va en Host: desde WSL no siempre se resuelven los nombres. */
export interface Direccion { nombre: string; dns: string; ip: string; puerto: number; /** De la misma cuenta de Tailscale. */ mia: boolean }

/** La otra PC no contestó (apagada, sin red) o lo que contestó no es de una PC del equipo. */
export class SinRespuesta extends Error {}
/** Contestó que no. */
export class Rechazo extends Error {
  constructor(readonly estado: number, mensaje: string) { super(mensaje); }
}

export const direccionDe = (e: EquipoTailscale): Direccion => ({ nombre: e.nombre, dns: e.dns, ip: e.ip, puerto: puertoPcs(), mia: e.mia });

/**
 * Las PC encendidas de la red privada. GEEPER_PCS_VECINAS («127.0.0.1:3402,…») es sólo para probar dos Geeper en el
 * mismo equipo, sin Tailscale.
 */
export async function direcciones(): Promise<Direccion[]> {
  const prueba = process.env.GEEPER_PCS_VECINAS;
  if (prueba) return prueba.split(",").map((v) => { const [ip, puerto] = v.trim().split(":"); return { nombre: v, dns: ip!, ip: ip!, puerto: Number(puerto), mia: true }; });
  return (await estadoTailscale()).otras.filter((o) => o.enLinea).map(direccionDe);
}

interface Opciones {
  metodo?: string;
  cuerpo?: unknown;
  /** Manda este archivo como cuerpo. */
  subir?: { archivo: string; sha: string; bytes: number };
  /** Guarda la respuesta en este archivo y comprueba su huella. */
  bajar?: { archivo: string; sha: string };
  /** Con quién se habla; sin esto el pedido va sin firma. */
  firma?: { equipo: Pick<Equipo, "id" | "clave">; para: string };
  /** Cuánto puede pasar sin que llegue nada. */
  ms?: number;
  signal?: AbortSignal;
}

const MAX_RESPUESTA = 8_000_000;

function enviar(d: Direccion, ruta: string, op: Opciones, cabeceras: http.OutgoingHttpHeaders, cuerpo: Buffer | null): Promise<http.IncomingMessage> {
  return new Promise((ok, mal) => {
    const req = http.request({ host: d.ip, port: d.puerto, path: ruta, method: op.metodo ?? "GET", headers: { host: `${d.dns}:${d.puerto}`, ...cabeceras }, signal: op.signal, timeout: op.ms ?? 8000 }, ok);
    req.on("timeout", () => req.destroy(new Error("sin respuesta a tiempo")));
    req.on("error", mal);
    if (op.subir) pipeline(createReadStream(op.subir.archivo), req).catch(mal);
    else req.end(cuerpo ?? undefined);
  });
}

async function leerTodo(r: http.IncomingMessage): Promise<Buffer> {
  const partes: Buffer[] = [];
  let bytes = 0;
  for await (const p of r as AsyncIterable<Buffer>) {
    bytes += p.length;
    if (bytes > MAX_RESPUESTA) throw new Error("respuesta demasiado larga");
    partes.push(p);
  }
  return Buffer.concat(partes);
}

/** Un pedido a otra PC. Devuelve su respuesta (JSON ya leído) o lanza `SinRespuesta` o `Rechazo`. */
export async function pedir(d: Direccion, ruta: string, op: Opciones = {}): Promise<unknown> {
  const cuerpo = op.cuerpo === undefined ? null : Buffer.from(JSON.stringify(op.cuerpo));
  const nonce = randomUUID();
  const cabeceras: http.OutgoingHttpHeaders = {};
  if (op.subir) cabeceras["content-length"] = op.subir.bytes;
  else if (cuerpo) Object.assign(cabeceras, { "content-type": "application/json", "content-length": cuerpo.length });
  if (op.firma) {
    const { equipo, para } = op.firma;
    Object.assign(cabeceras, cabecerasFirma(equipo.clave, { metodo: op.metodo ?? "GET", ruta, de: equipo.id, para, hora: Date.now(), nonce, cuerpo: op.subir?.sha ?? sha256(cuerpo ?? "") }));
  }
  const comprobar = (r: http.IncomingMessage, huella: string) => {
    if (!op.firma) return;
    const dada = r.headers["x-geeper-prueba"];
    if (typeof dada !== "string" || !igual(dada, firmarRespuesta(op.firma.equipo.clave, nonce, r.statusCode ?? 0, huella))) throw new SinRespuesta("La respuesta no es de una computadora del equipo");
  };
  try {
    const r = await enviar(d, ruta, op, cabeceras, cuerpo);
    if (op.bajar && r.statusCode === 200) {
      comprobar(r, op.bajar.sha);
      await fs.mkdir(path.dirname(op.bajar.archivo), { recursive: true });
      await pipeline(r, createWriteStream(op.bajar.archivo));
      if ((await sha256Archivo(op.bajar.archivo)) !== op.bajar.sha) throw new SinRespuesta("Un archivo llegó incompleto");
      return null;
    }
    const texto = await leerTodo(r);
    comprobar(r, sha256(texto));
    const datos = texto.length ? (JSON.parse(texto.toString("utf8")) as { error?: unknown }) : null;
    if (r.statusCode !== 200) throw new Rechazo(r.statusCode ?? 0, typeof datos?.error === "string" ? datos.error.slice(0, 500) : "");
    return datos;
  } catch (e) {
    if (e instanceof Rechazo || e instanceof SinRespuesta || op.signal?.aborted) throw e;
    throw new SinRespuesta(e instanceof Error ? e.message : String(e));
  }
}


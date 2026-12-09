/**
 * Cliente de content/v1 (contenido.ts): Geeper le pide a la consola Dimerso la ficha de un producto
 * (hechos verificados, capturas de cuentas demo, lo que no hace), le hace preguntas y baja capturas.
 * Ver docs/INTEGRACIONES.md §2.
 *
 * - Misma configuración y misma firma que el resumen de campañas (enviar.ts): `GEEPER_CONSOLA_*`,
 *   console-sig-v1, actor ACTOR_GEEPER. Sin configuración no se pide nada.
 * - Tiempo límite corto, sin seguir redirecciones y con los topes de tamaño del contrato: lo que
 *   llega de más se corta antes de leerlo entero.
 * - Todo lo que llega se valida con el esquema del contrato. Nunca lanza: devuelve un resultado con
 *   una frase simple para la persona.
 * - Caché en la carpeta de datos: `productos/<slug>/ficha.json` y `productos/<slug>/capturas/<id>.<ext>`,
 *   escritos de forma atómica. Slugs e ids se validan antes de usarlos como nombre de archivo.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PRODUCTOS_DIMERSO } from "../anuncios/esquema";
import { dirDatos } from "../rutas";
import {
  ACTOR_GEEPER,
  MAXIMO_BYTES_CAPTURA,
  MAXIMO_BYTES_FICHA,
  MOTIVO_PREGUNTA,
  RUTAS_CONTENIDO_GEEPER,
  TIPOS_DE_CAPTURA,
  ficha as esquemaFicha,
  pregunta as esquemaPregunta,
  respuesta as esquemaRespuesta,
  type Captura,
  type Ficha,
  type Pregunta,
  type Respuesta,
} from "./contenido";
import { configuracionConsola } from "./enviar";
import { firmarPedido } from "./firma";

type Entorno = Record<string, string | undefined>;

export type CodigoFallo =
  | "sin_configurar"
  | "invalido"
  | "no_soportado"
  | "no_existe"
  | "sin_permiso"
  | "demasiado_grande"
  | "respuesta_invalida"
  | "sin_conexion"
  | "error";

export type Resultado<T> = { ok: true; valor: T } | { ok: false; codigo: CodigoFallo; mensaje: string };

export interface OpcionesCliente {
  env?: Entorno;
  tiempoLimiteMs?: number;
}

const TIEMPO_LIMITE_MS = 8000;
const TIEMPO_LIMITE_CAPTURA_MS = 15000;
/** Una respuesta a una pregunta es chica; este tope sobra. */
const MAXIMO_BYTES_RESPUESTA = 64 * 1024;
const PATRON_SLUG = /^[a-z][a-z0-9-]{0,31}$/;
const PATRON_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const EXTENSION: Record<(typeof TIPOS_DE_CAPTURA)[number], string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

const fallo = <T>(codigo: CodigoFallo, mensaje: string): Resultado<T> => ({ ok: false, codigo, mensaje });

/** Nombre para mostrar: el de Dimerso si es uno de sus productos; si no, el slug. */
export function nombreDeProducto(slug: string): string {
  return (PRODUCTOS_DIMERSO as Record<string, string>)[slug] ?? slug;
}

export function dirProducto(slug: string): string {
  if (!PATRON_SLUG.test(slug)) throw new Error("Producto inválido");
  return path.join(dirDatos(), "productos", slug);
}

export function rutaFicha(slug: string): string {
  return path.join(dirProducto(slug), "ficha.json");
}

/** Ruta de la captura en caché, relativa a la carpeta de datos (la que sirve /api/archivos). */
export function rutaCaptura(slug: string, c: Pick<Captura, "id" | "tipo">): string {
  if (!PATRON_ID.test(c.id)) throw new Error("Captura inválida");
  return path.join("productos", slug, "capturas", `${c.id}.${EXTENSION[c.tipo]}`);
}

async function escribirAtomico(destino: string, datos: string | Uint8Array): Promise<void> {
  await fs.mkdir(path.dirname(destino), { recursive: true });
  const tmp = `${destino}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  try {
    await fs.writeFile(tmp, datos);
    await fs.rename(tmp, destino);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** La ficha guardada la última vez que se trajo, o null si no hay (o no es válida). */
export async function leerFichaEnCache(slug: string | null | undefined): Promise<Ficha | null> {
  if (!slug || !PATRON_SLUG.test(slug)) return null;
  try {
    const r = esquemaFicha.safeParse(JSON.parse(await fs.readFile(rutaFicha(slug), "utf8")));
    return r.success && r.data.producto === slug ? r.data : null;
  } catch {
    return null;
  }
}

function mensajeDeFallo(e: unknown): string {
  const nombre = e instanceof Error ? e.name : "";
  if (nombre === "TimeoutError" || nombre === "AbortError") return "La consola no respondió a tiempo.";
  return "No hubo conexión con la consola.";
}

/** Lee el cuerpo sin pasar de `maximo` bytes: si la respuesta es más grande, corta y devuelve null. */
async function leerConTope(r: Response, maximo: number): Promise<Uint8Array | null> {
  const declarado = Number(r.headers.get("content-length"));
  if (Number.isFinite(declarado) && declarado > maximo) {
    await r.body?.cancel().catch(() => undefined);
    return null;
  }
  if (!r.body) return new Uint8Array();
  const lector = r.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximo) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos);
}

/** Qué significa una respuesta que no salió bien, en palabras simples. */
function falloHttp<T>(status: number, texto: string, nombre: string, queNoExiste: string): Resultado<T> {
  if (status === 404 && texto.includes("not_supported")) return fallo("no_soportado", `${nombre} todavía no comparte su contenido con Geeper.`);
  if (status === 404 && texto.includes("not_found")) return fallo("no_existe", queNoExiste);
  if (status === 404) return fallo("no_soportado", "La consola todavía no sabe dar el contenido de los productos.");
  if (texto.includes("not_configured")) return fallo("no_soportado", `La consola todavía no está conectada con ${nombre}.`);
  if (texto.includes("upstream_")) return fallo("sin_conexion", `${nombre} no respondió bien; prueba más tarde.`);
  if (status === 400) return fallo("invalido", "La consola no entendió el pedido: quizá espera otra versión de Geeper.");
  if (status === 401 && texto.includes("timestamp_out_of_window")) return fallo("sin_permiso", "La hora de esta computadora no coincide con la de la consola.");
  if (status === 401 || status === 403) return fallo("sin_permiso", "La consola no reconoció a Geeper: revisen la clave compartida.");
  if (status === 413) return fallo("demasiado_grande", "Lo que se pidió es demasiado grande.");
  if (status === 502 || status === 503 || status === 504) return fallo("sin_conexion", `${nombre} no respondió bien; prueba más tarde.`);
  return fallo("error", `La consola respondió con un error (${status}).`);
}

interface Pedido {
  metodo: "GET" | "POST";
  ruta: string;
  cuerpo?: string;
  maximo: number;
  tiempoLimiteMs: number;
  nombre: string;
  queNoExiste: string;
  env?: Entorno;
}

/** Hace el pedido firmado y devuelve los bytes (con su tipo) o un fallo ya explicado. */
async function pedirFirmado(p: Pedido): Promise<Resultado<{ bytes: Uint8Array; tipo: string }>> {
  const cfg = configuracionConsola(p.env);
  if (!cfg) return fallo("sin_configurar", "Geeper no está conectado a la consola de Dimerso.");
  let url: URL;
  try {
    url = new URL(`${cfg.base}${p.ruta}`);
  } catch {
    return fallo("invalido", "La dirección de la consola no es válida.");
  }
  try {
    const escritura = p.metodo === "POST";
    const firma = firmarPedido({
      metodo: p.metodo,
      audiencia: cfg.audiencia,
      ruta: url.pathname,
      cuerpo: p.cuerpo ?? "",
      actor: ACTOR_GEEPER,
      ...(escritura ? { motivo: MOTIVO_PREGUNTA, idempotencia: randomBytes(18).toString("base64url") } : {}),
      secreto: cfg.secreto,
    });
    const r = await fetch(url, {
      method: p.metodo,
      headers: { ...firma, ...(p.cuerpo !== undefined ? { "content-type": "application/json" } : {}) },
      body: p.cuerpo,
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(p.tiempoLimiteMs),
    });
    if (r.status !== 200) {
      const texto = (await leerConTope(r, 16 * 1024).catch(() => null)) ?? new Uint8Array();
      console.warn(`[consola] content/v1 respondió ${r.status} a ${p.metodo} ${url.pathname}`);
      return falloHttp(r.status, Buffer.from(texto).toString("utf8"), p.nombre, p.queNoExiste);
    }
    const bytes = await leerConTope(r, p.maximo);
    if (!bytes) return fallo("demasiado_grande", `Lo que mandó ${p.nombre} es demasiado grande: no se usó.`);
    return { ok: true, valor: { bytes, tipo: (r.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() } };
  } catch (e) {
    console.warn(`[consola] content/v1 falló: ${e instanceof Error ? e.message : String(e)}`);
    return fallo("sin_conexion", mensajeDeFallo(e));
  }
}

function rutaDe(plantilla: string, slug: string, id?: string): string {
  return plantilla.replace("{producto}", encodeURIComponent(slug)).replace("{id}", encodeURIComponent(id ?? ""));
}

function jsonDe(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    return undefined;
  }
}

/** Pide la ficha del producto, la valida y la guarda en caché. */
export async function pedirFicha(slug: string, op: OpcionesCliente = {}): Promise<Resultado<Ficha>> {
  if (!PATRON_SLUG.test(slug)) return fallo("invalido", "Ese producto no es válido.");
  const nombre = nombreDeProducto(slug);
  const r = await pedirFirmado({
    metodo: "GET", ruta: rutaDe(RUTAS_CONTENIDO_GEEPER.ficha.ruta, slug), maximo: MAXIMO_BYTES_FICHA,
    tiempoLimiteMs: op.tiempoLimiteMs ?? TIEMPO_LIMITE_MS, nombre, queNoExiste: `La consola no conoce a ${nombre}.`, env: op.env,
  });
  if (!r.ok) return r;
  const f = esquemaFicha.safeParse(jsonDe(r.valor.bytes));
  if (!f.success || f.data.producto !== slug) return fallo("respuesta_invalida", `La ficha de ${nombre} no tiene la forma esperada: no se usó nada.`);
  try {
    await escribirAtomico(rutaFicha(slug), JSON.stringify(f.data, null, 2));
  } catch (e) {
    console.warn(`[consola] no se pudo guardar la ficha de ${slug}: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { ok: true, valor: f.data };
}

/** Le pregunta algo al producto. La respuesta sólo vale si cumple el contrato. */
export async function preguntar(slug: string, entrada: Pregunta, op: OpcionesCliente = {}): Promise<Resultado<Respuesta>> {
  if (!PATRON_SLUG.test(slug)) return fallo("invalido", "Ese producto no es válido.");
  const p = esquemaPregunta.safeParse(entrada);
  if (!p.success) return fallo("invalido", "La pregunta tiene que tener entre 3 y 500 letras.");
  const nombre = nombreDeProducto(slug);
  const r = await pedirFirmado({
    metodo: "POST", ruta: rutaDe(RUTAS_CONTENIDO_GEEPER.pregunta.ruta, slug), cuerpo: JSON.stringify(p.data), maximo: MAXIMO_BYTES_RESPUESTA,
    tiempoLimiteMs: op.tiempoLimiteMs ?? TIEMPO_LIMITE_MS, nombre, queNoExiste: `La consola no conoce a ${nombre}.`, env: op.env,
  });
  if (!r.ok) return r;
  const v = esquemaRespuesta.safeParse(jsonDe(r.valor.bytes));
  if (!v.success) return fallo("respuesta_invalida", `La respuesta de ${nombre} no tiene la forma esperada: no se usó.`);
  return { ok: true, valor: v.data };
}

/** ¿Los primeros bytes son de verdad del tipo que dice? */
function firmaDeImagen(b: Uint8Array, tipo: (typeof TIPOS_DE_CAPTURA)[number]): boolean {
  const ascii = (ini: number, fin: number) => Buffer.from(b.subarray(ini, fin)).toString("latin1");
  if (tipo === "image/png") return b.length > 8 && b[0] === 0x89 && ascii(1, 4) === "PNG";
  if (tipo === "image/jpeg") return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
  return b.length > 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP";
}

/**
 * Baja una captura de la ficha en caché y la guarda. Si ya está guardada, no la vuelve a pedir.
 * Devuelve la ruta relativa a la carpeta de datos.
 */
export async function bajarCaptura(slug: string, id: string, op: OpcionesCliente & { fichaActual?: Ficha } = {}): Promise<Resultado<{ ruta: string; captura: Captura }>> {
  if (!PATRON_SLUG.test(slug) || !PATRON_ID.test(id)) return fallo("invalido", "Esa captura no es válida.");
  const nombre = nombreDeProducto(slug);
  const f = op.fichaActual ?? (await leerFichaEnCache(slug));
  const c = f?.capturas.find((x) => x.id === id);
  if (!c) return fallo("no_existe", `Esa captura no está en la ficha de ${nombre}: vuelve a traer lo real.`);
  const ruta = rutaCaptura(slug, c);
  const abs = path.join(dirDatos(), ruta);
  try {
    if ((await fs.stat(abs)).size > 0) return { ok: true, valor: { ruta, captura: c } };
  } catch {
    /* no está: se baja */
  }
  const r = await pedirFirmado({
    metodo: "GET", ruta: rutaDe(RUTAS_CONTENIDO_GEEPER.captura.ruta, slug, id), maximo: MAXIMO_BYTES_CAPTURA,
    tiempoLimiteMs: op.tiempoLimiteMs ?? TIEMPO_LIMITE_CAPTURA_MS, nombre, queNoExiste: `Esa captura ya no está en ${nombre}.`, env: op.env,
  });
  if (!r.ok) return r;
  const { bytes, tipo } = r.valor;
  if (tipo !== c.tipo || !firmaDeImagen(bytes, c.tipo)) return fallo("respuesta_invalida", `La captura de ${nombre} no es la imagen que dice ser: no se usó.`);
  try {
    await escribirAtomico(abs, bytes);
  } catch {
    return fallo("error", "No se pudo guardar la captura en esta computadora.");
  }
  return { ok: true, valor: { ruta, captura: c } };
}

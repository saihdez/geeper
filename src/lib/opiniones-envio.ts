/**
 * «Cuéntanos», la parte que habla con el buzón (docs/OPINIONES.md). El motor arma el mensaje, lo guarda
 * en la cola local y lo manda al relevo; si no hay conexión queda «pendiente» y se manda después. Nunca
 * le da un error a la persona por no poder enviar.
 *
 * - `GEEPER_BUZON=0` apaga todo envío (los mensajes quedan guardados en la PC).
 * - `GEEPER_BUZON_URL` cambia la dirección del relevo: sólo `https://` hacia afuera o `http://127.0.0.1`
 *   (para probar con scripts/opiniones/buzon-local.ts).
 */
import { z } from "zod";
import { agregarMensaje, cambiarCola, contextoBase, estaCerrado, FORMATOS_ADJUNTO, leerCola, limpiarYCortar, MAX_ADJUNTO, MAX_CONTACTO, MAX_ERROR, MAX_TEXTO, Opinion, palabrasDeEstaPc, patronDeRuta, type Cola, type FuentesContexto, type Mensaje } from "./opiniones";

export const BUZON_POR_DEFECTO = "https://geeper-buzon.vercel.app";
const ESPERA_MS = 10_000;
const UNA_HORA = 60 * 60 * 1000;
const UN_DIA = 24 * UNA_HORA;
/** Cuántos pendientes se intentan por vuelta: una cola larga no se manda toda de golpe. */
const MAX_POR_VUELTA = 10;
const IDS_POR_PEDIDO = 20;

type Entorno = Record<string, string | undefined>;

const NOMBRE_CON_IP = /(?:^|[.-])\d{1,3}[.-]\d{1,3}[.-]\d{1,3}[.-]\d{1,3}(?:[.-]|$)/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const TERMINACIONES_LOCALES = [".localhost", ".local", ".internal", ".lan"];

/** Nombres que sólo existen en esta red: localhost, .local, .lan…, o sin punto («intranet»). */
function esNombreLocal(h: string): boolean {
  return h === "localhost" || TERMINACIONES_LOCALES.some((t) => h.endsWith(t)) || (!h.includes(".") && !h.includes(":"));
}

function esIpv6Local(h: string): boolean {
  return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:");
}

/** Rangos IPv4 privados, de esta PC, reservados o de multidifusión. */
function esIpv4Reservada(a: number, b: number): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100) return b >= 64 && b <= 127;
  if (a === 172) return b >= 16 && b <= 31;
  if (a === 198) return b === 18 || b === 19;
  return (a === 169 && b === 254) || (a === 192 && b === 168);
}

/** ¿Es una dirección de esta red o de esta PC? (No se le manda nada, salvo a 127.0.0.1 para probar.) */
function esDeLaRedLocal(host: string): boolean {
  // Sin el punto final («localhost.»). Ninguna dirección IPv6 escrita a mano: hay demasiadas formas de
  // apuntar a esta PC (NAT64, mapeadas). Tampoco nombres con una IP dentro (127.0.0.1.nip.io).
  const h = host.toLowerCase().replace(/\.+$/, "");
  if (h.startsWith("[")) return true;
  if (NOMBRE_CON_IP.test(h) && !IPV4.test(h)) return true;
  if (esNombreLocal(h)) return true;
  if (h.includes(":")) return esIpv6Local(h);
  const n = h.split(".").map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isInteger(x) || x < 0 || x > 255)) return /^[\d.]+$/.test(h); // números raros («127.1»): fuera
  return esIpv4Reservada(n[0]!, n[1]!);
}

/** La dirección del relevo, o null si el envío está apagado. Una dirección que no se acepta vuelve a la de siempre. */
export function direccionBuzon(env: Entorno = process.env): string | null {
  if (env.GEEPER_BUZON === "0") return null;
  const pedida = env.GEEPER_BUZON_URL?.trim();
  if (!pedida) return BUZON_POR_DEFECTO;
  try {
    const u = new URL(pedida);
    const limpia = `${u.protocol}//${u.host}`;
    if (u.username || u.password) return BUZON_POR_DEFECTO;
    if (u.protocol === "http:" && u.hostname === "127.0.0.1") return limpia;
    if (u.protocol === "https:" && !esDeLaRedLocal(u.hostname)) return limpia;
  } catch {
    // Mal escrita: la de siempre.
  }
  return BUZON_POR_DEFECTO;
}

export interface DepsEnvio {
  fetch?: typeof fetch;
  env?: Entorno;
  ahora?: () => number;
  /** Archivo de la cola (pruebas). */
  archivo?: string;
}

const ID_BUZON = /^[1-9]\d{0,8}\.[A-Za-z0-9_-]{43}$/;

/** Lo que el relevo dice de un mensaje. Es dato de fuera: se valida antes de guardarlo. */
const EstadoRemoto = z.object({
  id: z.string().regex(ID_BUZON),
  estado: z.enum(["recibida", "en-lista", "hecha", "descartada"]),
  publico: z.number().int().positive().nullable(),
  version: z.string().regex(/^\d+\.\d+\.\d+$/).nullable(),
  motivo: z.string().max(200).nullable(),
});

type Resultado = "enviado" | "rechazado" | "sin-conexion";

const MAX_RESPUESTA = 64 * 1024;

/** Lee la respuesta del relevo sin pasar de 64 KB: es de fuera y no se confía en su tamaño. */
async function jsonCorto(r: Response): Promise<unknown> {
  if (!r.body) return null;
  const lector = r.body.getReader();
  const trozos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPUESTA) {
      await lector.cancel().catch(() => undefined);
      throw new Error("respuesta demasiado grande");
    }
    trozos.push(value);
  }
  return JSON.parse(Buffer.concat(trozos).toString("utf8"));
}

async function pedir(d: DepsEnvio, url: string, init: RequestInit): Promise<Response> {
  // Sin seguir redirecciones: el mensaje sólo va a la dirección que se eligió.
  return (d.fetch ?? fetch)(url, { ...init, redirect: "error", signal: AbortSignal.timeout(ESPERA_MS) });
}

const g = globalThis as unknown as { __opinionesEnVuelo?: Set<string>; __opinionesUltimoFallo?: number; __opinionesMantenimiento?: Promise<void> };
const enVuelo = () => (g.__opinionesEnVuelo ??= new Set<string>());

/**
 * Manda un mensaje pendiente. Un mismo mensaje no sale dos veces a la vez (la marca `enVuelo`), y al
 * recibirse deja de estar pendiente, así que tampoco sale dos veces seguidas.
 */
async function entregar(clave: string, d: DepsEnvio): Promise<Resultado> {
  const base = direccionBuzon(d.env);
  if (!base || enVuelo().has(clave)) return "sin-conexion";
  enVuelo().add(clave);
  try {
    const m = (await leerCola(d.archivo)).mensajes.find((x) => x.clave === clave);
    if (!m || m.estado !== "pendiente" || m.id) return "enviado";
    let r: Response;
    try {
      r = await pedir(d, `${base}/api/opinion`, { method: "POST", headers: { "content-type": "application/json", "user-agent": "geeper" }, body: JSON.stringify(m.opinion) });
    } catch {
      return "sin-conexion";
    }
    if (r.status === 201 || r.status === 200) {
      const id = ((await jsonCorto(r).catch(() => null)) as { id?: unknown } | null)?.id;
      if (typeof id !== "string" || !ID_BUZON.test(id)) return "sin-conexion";
      await cambiarCola((c) => {
        const mio = c.mensajes.find((x) => x.clave === clave);
        if (mio && mio.estado === "pendiente") Object.assign(mio, { id, estado: "recibida" });
      }, d.archivo);
      return "enviado";
    }
    // El relevo no lo acepta tal como está (400, 413, 415): reintentar no cambia nada.
    if (r.status === 400 || r.status === 413 || r.status === 415) {
      await cambiarCola((c) => {
        const mio = c.mensajes.find((x) => x.clave === clave);
        if (mio && mio.estado === "pendiente") Object.assign(mio, { estado: "descartada", motivo: "No se pudo enviar desde esta versión de Geeper." });
      }, d.archivo);
      return "rechazado";
    }
    return "sin-conexion"; // 429, 5xx: más tarde
  } finally {
    enVuelo().delete(clave);
  }
}

/**
 * Guarda el mensaje y lo intenta enviar (10 s como mucho). Devuelve cómo quedó: «recibida» si llegó,
 * «pendiente» si no hubo conexión. Un voto repetido a la misma idea no se vuelve a guardar.
 */
export async function enviar(opinion: Opinion, d: DepsEnvio = {}): Promise<Mensaje> {
  const ahora = new Date((d.ahora ?? Date.now)());
  const guardado = await cambiarCola((c) => {
    if (opinion.tipo === "voto" && opinion.ref !== undefined) {
      const previo = c.mensajes.find((m) => m.opinion.tipo === "voto" && m.opinion.ref === opinion.ref);
      if (c.votos.includes(opinion.ref)) return previo ?? null;
      c.votos.push(opinion.ref);
    }
    return agregarMensaje(c, opinion, ahora);
  }, d.archivo);
  if (!guardado) return { clave: "", creado: ahora.toISOString(), opinion, estado: "recibida" };
  if (guardado.estado === "pendiente") await entregar(guardado.clave, d);
  return (await leerCola(d.archivo)).mensajes.find((m) => m.clave === guardado.clave) ?? guardado;
}

/** Manda lo que quedó pendiente, como mucho una vez por hora (salvo `forzar`). Para en el primer fallo de conexión. */
export async function reintentarPendientes(d: DepsEnvio = {}, forzar = false): Promise<number> {
  if (!direccionBuzon(d.env)) return 0;
  const ahora = (d.ahora ?? Date.now)();
  const toca = await cambiarCola((c) => {
    if (!c.mensajes.some((m) => m.estado === "pendiente")) return false;
    if (!forzar && c.reintentado && ahora - Date.parse(c.reintentado) < UNA_HORA) return false;
    c.reintentado = new Date(ahora).toISOString();
    return true;
  }, d.archivo);
  if (!toca) return 0;
  let enviados = 0;
  const pendientes = (await leerCola(d.archivo)).mensajes.filter((m) => m.estado === "pendiente").slice(0, MAX_POR_VUELTA);
  for (const m of pendientes) {
    const r = await entregar(m.clave, d);
    if (r === "sin-conexion") break;
    if (r === "enviado") enviados++;
  }
  return enviados;
}

/**
 * Pregunta al relevo en qué va cada mensaje abierto, una vez al día (salvo `forzar`). Si falla, se
 * vuelve a intentar pasada una hora. Devuelve cuántos cambiaron.
 */
export async function sincronizarEstados(d: DepsEnvio = {}, forzar = false): Promise<number> {
  const base = direccionBuzon(d.env);
  if (!base) return 0;
  const ahora = (d.ahora ?? Date.now)();
  const cola = await leerCola(d.archivo);
  const abiertos = cola.mensajes.filter((m) => m.id && !estaCerrado(m.estado));
  if (!abiertos.length) return 0;
  if (!forzar) {
    if (cola.revisado && ahora - Date.parse(cola.revisado) < UN_DIA) return 0;
    if (g.__opinionesUltimoFallo && ahora - g.__opinionesUltimoFallo < UNA_HORA) return 0;
  }
  const nuevos = new Map<string, z.infer<typeof EstadoRemoto>>();
  try {
    for (let i = 0; i < abiertos.length; i += IDS_POR_PEDIDO) {
      const ids = abiertos.slice(i, i + IDS_POR_PEDIDO).map((m) => m.id!);
      const r = await pedir(d, `${base}/api/estado?ids=${ids.map(encodeURIComponent).join(",")}`, { headers: { "user-agent": "geeper" } });
      if (!r.ok) throw new Error(`estado ${r.status}`);
      const lista = z.array(z.unknown()).max(IDS_POR_PEDIDO).parse(await jsonCorto(r));
      for (const crudo of lista) {
        const e = EstadoRemoto.safeParse(crudo);
        // Sólo lo que se preguntó: una respuesta no puede cambiar otros mensajes.
        if (e.success && ids.includes(e.data.id)) nuevos.set(e.data.id, e.data);
      }
    }
  } catch {
    g.__opinionesUltimoFallo = ahora;
    return 0;
  }
  g.__opinionesUltimoFallo = undefined;
  return cambiarCola((c) => {
    let cambios = 0;
    for (const m of c.mensajes) {
      const e = m.id ? nuevos.get(m.id) : undefined;
      if (!e || estaCerrado(m.estado)) continue;
      const antes = JSON.stringify([m.estado, m.publico, m.version, m.motivo]);
      m.estado = e.estado;
      if (e.publico !== null) m.publico = e.publico;
      if (e.version !== null) m.version = e.version;
      if (e.motivo !== null) m.motivo = e.motivo;
      if (antes !== JSON.stringify([m.estado, m.publico, m.version, m.motivo])) cambios++;
    }
    c.revisado = new Date(ahora).toISOString();
    return cambios;
  }, d.archivo);
}

/** Reintenta y sincroniza de fondo, una sola vuelta a la vez. Nunca lanza. */
export function mantenimiento(d: DepsEnvio = {}, forzar = false): Promise<void> {
  g.__opinionesMantenimiento ??= (async () => {
    await reintentarPendientes(d, forzar);
    await sincronizarEstados(d, forzar);
  })()
    .catch(() => undefined)
    .finally(() => {
      g.__opinionesMantenimiento = undefined;
    });
  return g.__opinionesMantenimiento;
}

// ── Armar el mensaje ────────────────────────────────────────────────────────────────────────────

/** Lo único que manda el navegador. Todo lo demás (versión, equipo, el fallo del trabajo) lo pone el motor. */
export const Entrada = z.strictObject({
    tipo: z.enum(["error", "idea", "duda", "gusto", "voto"]),
    texto: z.string().max(20_000).default(""),
    contacto: z.string().max(1000).optional(),
    /** La dirección de la página donde estaba (`location.pathname`): sale sólo su patrón. */
    pantalla: z.string().max(2000).optional(),
    trabajoId: z.string().max(64).optional(),
    valoracion: z.enum(["bien", "mal"]).optional(),
    ref: z.number().int().positive().optional(),
    /** Un archivo de texto leído en el navegador: sólo su tipo y su contenido, nunca su nombre. */
    adjunto: z.strictObject({ formato: z.enum(FORMATOS_ADJUNTO), texto: z.string().max(200_000) }).optional(),
    /** La interfaz es la de Geeper en la web (la puerta le quita al pedido las señas de dónde viene). */
    web: z.boolean().optional(),
});
export type Entrada = z.infer<typeof Entrada>;

export interface TrabajoParaAvisar {
  tipo: string;
  motor: string;
  etapa: string;
  error: string | null;
}

export interface FuentesMensaje extends FuentesContexto {
  /** Busca el trabajo que falló (en la base). */
  trabajo?: (id: string) => Promise<TrabajoParaAvisar | null>;
  ocultar?: readonly string[];
}

/** Lo mínimo que tiene que traer cada tipo; lanza con el texto para la persona. */
function exigirLoMinimo(entrada: Entrada, texto: string, hayTrabajo: boolean): void {
  if (entrada.tipo === "voto" && entrada.ref === undefined) throw new Error("Falta decir a qué idea te sumas.");
  if (entrada.tipo === "gusto" && !entrada.valoracion) throw new Error("Falta decir si quedó como querías.");
  const traeArchivo = !!entrada.adjunto?.texto.trim();
  if ((entrada.tipo === "idea" || entrada.tipo === "duda") && !texto && !traeArchivo) throw new Error("Escribe tu mensaje antes de enviarlo.");
  if (entrada.tipo === "error" && !texto && !hayTrabajo && !traeArchivo) throw new Error("Cuéntanos qué pasó antes de enviarlo.");
}

/** El adjunto limpio, sólo en errores, ideas y dudas. */
function adjuntoDe(entrada: Entrada, corta: (s: string, max: number) => string): Opinion["adjunto"] | undefined {
  const conAdjunto = entrada.tipo === "error" || entrada.tipo === "idea" || entrada.tipo === "duda";
  const texto = entrada.adjunto && conAdjunto ? corta(entrada.adjunto.texto, MAX_ADJUNTO) : "";
  return texto && entrada.adjunto ? { formato: entrada.adjunto.formato, texto } : undefined;
}

/**
 * Arma el mensaje tal como saldría de la PC: texto limpio, pantalla como patrón, y del trabajo sólo su
 * tipo, motor, etapa y error ya limpios. Lanza con un texto para la persona si falta lo mínimo.
 */
export async function armarOpinion(entrada: Entrada, cola: Pick<Cola, "instalacion">, f: FuentesMensaje = {}): Promise<Opinion> {
  const ocultar = f.ocultar ?? palabrasDeEstaPc();
  const esVoto = entrada.tipo === "voto";
  const texto = esVoto ? "" : limpiarYCortar(entrada.texto, MAX_TEXTO, ocultar);
  const contacto = entrada.contacto?.trim().slice(0, MAX_CONTACTO);
  const crudo = entrada.trabajoId && f.trabajo ? await f.trabajo(entrada.trabajoId) : null;
  exigirLoMinimo(entrada, texto, !!crudo);
  const corta = (s: string, max: number) => limpiarYCortar(s, max, ocultar);
  const adjunto = adjuntoDe(entrada, corta);
  return Opinion.parse({
    v: 1,
    tipo: entrada.tipo,
    texto,
    ...(contacto && !esVoto ? { contacto } : {}),
    instalacion: cola.instalacion,
    ...(esVoto ? { ref: entrada.ref } : {}),
    ...(adjunto ? { adjunto } : {}),
    contexto: {
      ...(await contextoBase({ ...f, web: entrada.web ?? f.web })),
      ...(entrada.pantalla ? { pantalla: patronDeRuta(entrada.pantalla) } : {}),
      ...(crudo ? { trabajo: { tipo: corta(crudo.tipo, 80), motor: corta(crudo.motor, 80), etapa: corta(crudo.etapa, 200), error: corta(crudo.error ?? "", MAX_ERROR) } } : {}),
      ...(entrada.valoracion && !esVoto ? { valoracion: entrada.valoracion } : {}),
    },
  });
}

/** Lo que la interfaz sabe de un mensaje: sin el identificador del buzón ni la instalación. */
export interface MensajeVisible {
  clave: string;
  creado: string;
  tipo: Opinion["tipo"];
  texto: string;
  estado: Mensaje["estado"];
  publico?: number;
  version?: string;
  motivo?: string;
  avisado: boolean;
  /** Llevó un archivo adjunto (su formato). */
  adjunto?: string;
}

export function visible(m: Mensaje): MensajeVisible {
  return { clave: m.clave, creado: m.creado, tipo: m.opinion.tipo, texto: m.opinion.texto, estado: m.estado, publico: m.publico, version: m.version, motivo: m.motivo, avisado: !!m.avisado, ...(m.opinion.adjunto ? { adjunto: m.opinion.adjunto.formato } : {}) };
}

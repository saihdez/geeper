/**
 * Ejecutor de `publicar.subir` (PUBLICAR.md §9). Cada etapa es idempotente y guarda su avance en el
 * payload, así un reinicio retoma la misma sesión de subida y nunca publica dos veces.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { sha256Archivo } from "@/lib/archivos";
import { Espera, type Payload } from "@/lib/cola";
import { db } from "@/lib/db";
import { dirProyecto } from "@/lib/rutas";
import { conCuenta, cuentaLista } from "./cuentas";
import { admite, obtenerRed } from "./index";
import type { OpcionesPublicar } from "./opciones";
import { cargarAppsPuente } from "./puente";
import { verificarSalida } from "./salida";
import { tapar } from "./secretos";
import { ErrorRed, type ArchivoVideo, type CuentaDescifrada, type MetaPublicacion, type Perfil, type Privacidad, type Red, type Sesion } from "./tipos";

export interface CtxPublicar {
  log: (linea: string) => void;
  etapa: (e: string, progreso: number) => Promise<void>;
  guardar: (payload: Payload) => Promise<void>;
  signal: AbortSignal;
}

export interface PayloadPublicar extends Payload {
  publicacionId: string;
  sesion?: Sesion | null;
  bytesConfirmados?: number;
  subido?: boolean;
  cerrada?: boolean;
  /** Hora en que se llamó a `publicar` (Instagram), para reconocer lo publicado tras un corte. */
  publicando?: string;
  publicado?: { idExterno: string; url: string | null; borrador: boolean } | null;
  /** Ya falló por pasarse de su hora: si la persona vuelve a intentar, sale enseguida. */
  confirmadaTarde?: boolean;
  /** Cortes de red seguidos (se espera y se reintenta sin gastar intentos, hasta un tope). */
  cortes?: number;
  /** Copia congelada de la portada para poner como miniatura (sólo redes con `miniatura`). */
  miniatura?: string;
  miniaturaHecha?: boolean;
  miniaturaError?: string;
  /** Las opciones de la red, congeladas al encolar (opciones.ts). */
  opciones?: OpcionesPublicar;
}

export const ESPERA_VPN_MS = 60_000;
export const ESPERA_CORTE_MS = 2 * 60_000;
export const MAX_CORTES = 6;
export const SONDEO_MS = 10_000;
export const MAX_PROCESO_MS = 60 * 60_000;

const dormir = (ms: number, signal: AbortSignal) =>
  new Promise<void>((ok, mal) => {
    if (signal.aborted) return mal(new Error("Cancelado"));
    const t = setTimeout(ok, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      mal(new Error("Cancelado"));
    }, { once: true });
  });

/** Corta si el VPN no está como se espera: el trabajo vuelve a la cola sin gastar el intento. */
export async function exigirVpn(): Promise<void> {
  const v = await verificarSalida();
  if (!v.ok) throw new Espera(new Date(Date.now() + ESPERA_VPN_MS), `Esperando VPN · ${v.detalle}`);
}

const hhmm = (d: Date) => d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", hour12: false });

/** Con qué empieza la etapa de lo que espera su hora. */
export const PROGRAMADO = "Programado: ";
/** Lo que se ve en Trabajos mientras espera su hora. */
export const etapaProgramada = (d: Date) => `${PROGRAMADO}sale el ${d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" })} a las ${hhmm(d)}`;
/** Con la PC apagada a la hora elegida, hasta cuánto después sale igual (lo mismo que el piloto). */
const TOLERANCIA_MS = 6 * 3_600_000;

/**
 * Sólo YouTube programa por su cuenta: en las demás, Geeper espera la hora y recién ahí sube. Se comprueba aquí, y no sólo
 * con `noAntesDe`, porque pausar y reanudar el trabajo lo borra; y en cada vuelta, porque esperar el VPN, la cuota o la
 * conexión puede llevarse la hora por delante. Lo que la red ya tiene en sus manos sigue hasta el final.
 */
async function esperarSuHora(pub: { id: string; programada: Date | null }, red: Red, p: PayloadPublicar, ctx: CtxPublicar): Promise<void> {
  const enLaRed = p.publicado || p.publicando || p.cerrada || (p.subido && !red.publicar && !red.cerrarSubida);
  if (!pub.programada || p.confirmadaTarde || enLaRed) return;
  const falta = pub.programada.getTime() - Date.now();
  if (falta > 0 && !red.programar) throw new Espera(pub.programada, etapaProgramada(pub.programada));
  if (-falta <= TOLERANCIA_MS) return;
  p.confirmadaTarde = true;
  await ctx.guardar(p);
  const error = "Se pasó la hora programada y el video no salió. Vuelve a intentar para que salga ahora.";
  await db.publicacion.update({ where: { id: pub.id }, data: { estado: "fallida", error } });
  throw new Error(error);
}

/** Lo que comparten las etapas de una subida: el payload que se va guardando, la red y la cuenta en uso. */
interface Subida {
  p: PayloadPublicar;
  ctx: CtxPublicar;
  red: Red;
  archivo: ArchivoVideo;
  meta: MetaPublicacion;
  /** Corre una llamada a la red con la cuenta; si el token se refresca, queda guardado para las siguientes. */
  usar: <T>(fn: (c: CuentaDescifrada) => Promise<T>) => Promise<T>;
  guardar: () => Promise<void>;
}

/** Comprueba el render (aprobado, formato admitido, MP4 intacto) y devuelve el archivo a subir. */
async function verificarRender(pub: { renderId: string }, red: Red): Promise<ArchivoVideo> {
  const render = await db.render.findUniqueOrThrow({ where: { id: pub.renderId }, include: { proyecto: true } });
  if (render.estado !== "aprobado") throw new Error("Sólo se publica un render aprobado por el QC");
  if (!admite(red, render.perfil)) throw new Error(`${red.nombre} no admite el formato ${render.perfil}`);
  const ruta = path.join(dirProyecto(render.proyecto.slug), render.ruta);
  const st = await fs.stat(ruta).catch(() => null);
  if (!st) throw new Error(`No encuentro el MP4 del render: ${render.ruta}`);
  const hash = await sha256Archivo(ruta);
  if (!render.hash) await db.render.update({ where: { id: render.id }, data: { hash } });
  else if (render.hash !== hash) throw new Error("El MP4 cambió desde que el QC lo aprobó: vuelve a renderizar antes de publicar");
  return { ruta, bytes: st.size, perfil: render.perfil as Perfil, duracion: render.duracion };
}

/** Pregunta a la red hasta dónde llegó la sesión anterior: la retoma, o la suelta si ya no sirve. */
async function retomarSesion(s: Subida, sesion: Sesion): Promise<void> {
  const { p, ctx, archivo } = s;
  const r = await s.usar((cc) => s.red.bytesRecibidos(cc, sesion, archivo));
  if (!r) {
    ctx.log("La sesión de subida anterior ya no sirve: se abre otra (la anterior nunca se publicó)");
    p.sesion = null;
    p.bytesConfirmados = 0;
  } else {
    p.bytesConfirmados = r.bytes;
    if (r.idExterno) p.sesion = { ...sesion, idExterno: r.idExterno, url: r.url ?? null };
    if (r.idExterno || r.bytes >= archivo.bytes) p.subido = true;
    ctx.log(`Retomo la subida: la red tiene ${r.bytes} de ${archivo.bytes} bytes`);
  }
  await s.guardar();
}

/** Abre la sesión de subida (o retoma la guardada), antes de mandar un solo byte. */
async function abrirSesion(s: Subida): Promise<void> {
  const { p, ctx, red } = s;
  if (p.sesion) await retomarSesion(s, p.sesion);
  if (!p.sesion && !p.subido) {
    await ctx.etapa(`Abriendo la subida en ${red.nombre}`, 0.03);
    p.sesion = await s.usar((cc) => red.iniciarSubida(cc, s.archivo, s.meta));
    p.bytesConfirmados = 0;
    await s.guardar(); // antes de subir: un reinicio retoma esta misma sesión
    ctx.log(`Sesión de subida abierta en ${red.nombre}`);
  }
}

/** Sube el archivo por tramos, guardando los bytes que la red confirma; corta si la red deja de avanzar. */
async function subirPorTramos(s: Subida): Promise<void> {
  const { p, ctx, red, archivo } = s;
  let bytes = p.bytesConfirmados ?? 0;
  let sinAvance = 0;
  while (!p.subido && bytes < archivo.bytes) {
    if (ctx.signal.aborted) throw new Error("Cancelado");
    const sesion = p.sesion!;
    const hasta = Math.min(archivo.bytes, bytes + red.tramo(sesion, archivo));
    const r = await s.usar((cc) => red.subirTramo(cc, sesion, archivo, bytes, hasta));
    if (r.idExterno) p.sesion = { ...sesion, idExterno: r.idExterno, url: r.url ?? null };
    if (r.bytes <= bytes && !r.idExterno) {
      if (++sinAvance >= 3) throw new ErrorRed("red", `${red.nombre} no confirmó bytes nuevos tras 3 tramos`);
    } else sinAvance = 0;
    bytes = Math.max(bytes, r.bytes);
    p.bytesConfirmados = bytes;
    if (r.idExterno || bytes >= archivo.bytes) p.subido = true;
    p.cortes = 0;
    await s.guardar();
    await ctx.etapa(`Subiendo a ${red.nombre}: ${Math.round((bytes / archivo.bytes) * 100)} %`, 0.05 + 0.75 * (bytes / archivo.bytes));
  }
  p.subido = true;
  await s.guardar();
}

/** Cierra la subida en las redes que lo piden (una sola vez). */
async function cerrarSubidaSiHace(s: Subida): Promise<void> {
  const { p, red } = s;
  if (!red.cerrarSubida || p.cerrada) return;
  await exigirVpn();
  const sesion = p.sesion!;
  await s.usar((cc) => red.cerrarSubida!(cc, sesion, s.meta));
  p.cerrada = true;
  await s.guardar();
}

/** Espera a que la red termine de procesar el video y devuelve su último estado. */
async function esperarProceso(s: Subida): Promise<Awaited<ReturnType<Red["consultar"]>>> {
  const { p, ctx, red } = s;
  const t0 = Date.now();
  let q = await s.usar((cc) => red.consultar(cc, p.sesion!));
  while (!q.listo) {
    if (q.error) throw new ErrorRed("red", `${red.nombre} rechazó el video: ${q.error}`);
    if (Date.now() - t0 > MAX_PROCESO_MS) throw new ErrorRed("red", `${red.nombre} sigue procesando tras 60 min: relanza el trabajo más tarde`);
    await ctx.etapa(`${red.nombre} procesando${q.detalle ? `: ${q.detalle}` : ""}`, 0.85);
    await dormir(SONDEO_MS, ctx.signal);
    q = await s.usar((cc) => red.consultar(cc, p.sesion!));
  }
  if (q.error) throw new ErrorRed("red", `${red.nombre} rechazó el video: ${q.error}`);
  return q;
}

/** Deja en el payload lo publicado: llama a `publicar` de la red o, si no tiene, toma el id que ya devolvió el proceso. */
async function registrarPublicado(s: Subida, q: Awaited<ReturnType<Red["consultar"]>>): Promise<void> {
  const { p, ctx, red, meta } = s;
  if (red.publicar) {
    await exigirVpn();
    await ctx.etapa(`Publicando en ${red.nombre}`, 0.95);
    p.publicando ??= new Date().toISOString();
    await s.guardar();
    const sesion = { ...p.sesion!, publicando: p.publicando };
    const r = await s.usar((cc) => red.publicar!(cc, sesion, meta));
    p.publicado = { idExterno: r.idExterno, url: r.url ?? null, borrador: false };
    return;
  }
  const id = q.idExterno ?? (typeof p.sesion?.idExterno === "string" ? p.sesion.idExterno : null);
  if (!id) throw new ErrorRed("red", `${red.nombre} terminó sin devolver el id del video`);
  const url = q.url ?? (typeof p.sesion?.url === "string" ? p.sesion.url : null);
  p.publicado = { idExterno: id, url, borrador: !!q.borrador || meta.privacidad === "borrador" };
}

/** Sube, cierra, espera el proceso y publica; se salta lo que el payload ya tiene hecho. */
async function subirYPublicar(s: Subida, pubId: string): Promise<void> {
  const { p } = s;
  if (p.publicado) return;
  // Iniciar o retomar la subida.
  if (!p.subido) {
    await abrirSesion(s);
    await subirPorTramos(s);
  }
  await cerrarSubidaSiHace(s);
  // Procesar.
  await db.publicacion.update({ where: { id: pubId }, data: { estado: "procesando" } });
  const q = await esperarProceso(s);
  // Publicar.
  await registrarPublicado(s, q);
  await s.guardar();
}

/** La portada del video (docs/PHOTOCRAFT.md): si falla, el video ya está publicado y sólo se avisa. */
async function ponerMiniatura(s: Subida): Promise<void> {
  const { p, ctx, red } = s;
  if (!p.miniatura || p.miniaturaHecha || !red.miniatura) return;
  try {
    await ctx.etapa(`Poniendo la portada en ${red.nombre}`, 0.97);
    const jpeg = await fs.readFile(p.miniatura);
    await s.usar((cc) => red.miniatura!(cc, p.publicado!.idExterno, jpeg));
    ctx.log("Portada puesta como miniatura");
  } catch (e) {
    // Cuota agotada: el trabajo espera y, al reanudar, sólo reintenta la miniatura (el video ya está en `p.publicado`).
    if (e instanceof ErrorRed && e.tipo === "cuota") throw e;
    p.miniaturaError = `Publicado, pero sin la portada: ${tapar(e instanceof Error ? e.message : String(e))}`;
    ctx.log(`Aviso: ${p.miniaturaError}`);
  }
  p.miniaturaHecha = true; // una vez: un reintento no debe repetir la subida del video por esto
  await s.guardar();
}

/** Marca la publicación como publicada (o borrador) y devuelve el resultado del trabajo. */
async function cerrarPublicacion(s: Subida, pubId: string): Promise<unknown> {
  const { p, ctx, red } = s;
  const fin = p.publicado!;
  await db.publicacion.update({
    where: { id: pubId },
    data: { estado: fin.borrador ? "borrador" : "publicada", idExterno: fin.idExterno, urlExterna: fin.url, error: p.miniaturaError ?? null, ...(fin.borrador ? {} : { publicadaEn: new Date() }) },
  });
  ctx.log(`Listo en ${red.nombre}: ${fin.borrador ? "borrador" : "publicado"} ${fin.url ?? fin.idExterno}`);
  return { publicacionId: pubId, idExterno: fin.idExterno, url: fin.url, borrador: fin.borrador };
}

/** Qué hacer con un error: esperar (VPN, cuota, corte de red) o dar la publicación por fallida o cancelada. Siempre lanza. */
async function manejarError(e: unknown, s: Subida, pubId: string): Promise<never> {
  const { p, ctx, red } = s;
  if (e instanceof Espera) {
    await db.publicacion.update({ where: { id: pubId }, data: { error: e.etapa } });
    throw e;
  }
  if (e instanceof ErrorRed && e.tipo === "cuota") {
    const hasta = e.hasta ?? new Date(Date.now() + 15 * 60_000);
    const etapa = `Cuota de ${red.nombre} agotada: reintenta a las ${hhmm(hasta)}`;
    ctx.log(tapar(e.message));
    await db.publicacion.update({ where: { id: pubId }, data: { error: etapa } });
    throw new Espera(hasta, etapa);
  }
  // Corte de conexión o error 5xx: se espera y se retoma la misma sesión, hasta un tope.
  const transitorio = e instanceof ErrorRed && e.tipo === "red" && (e.status === undefined || e.status >= 500);
  if (transitorio && !ctx.signal.aborted && (p.cortes ?? 0) < MAX_CORTES) {
    p.cortes = (p.cortes ?? 0) + 1;
    await s.guardar();
    const etapa = `Corte con ${red.nombre} (${p.cortes}/${MAX_CORTES}): reintento en 2 min`;
    ctx.log(tapar(e.message));
    throw new Espera(new Date(Date.now() + ESPERA_CORTE_MS), etapa);
  }
  const msg = tapar(e instanceof Error ? e.message : String(e));
  await db.publicacion.update({ where: { id: pubId }, data: ctx.signal.aborted ? { estado: "cancelada", error: "Cancelado por la persona" } : { estado: "fallida", error: msg.slice(0, 2000) } });
  throw new Error(msg);
}

export async function publicarSubir(trabajoId: string, entrada: Payload, ctx: CtxPublicar): Promise<unknown> {
  const p = { ...entrada } as PayloadPublicar;
  if (typeof p.publicacionId !== "string") throw new Error("Falta publicacionId en el payload");
  const pub = await db.publicacion.findUniqueOrThrow({ where: { id: p.publicacionId }, include: { cuenta: true } });
  if (pub.estado === "publicada" || pub.estado === "borrador") {
    ctx.log(`La publicación ya estaba cerrada (${pub.estado}): no se vuelve a subir`);
    return { publicacionId: pub.id, idExterno: pub.idExterno, url: pub.urlExterna, retomada: true };
  }
  if (pub.estado === "cancelada") throw new Error("La publicación fue cancelada");
  const red = obtenerRed(pub.cuenta.red);
  await esperarSuHora(pub, red, p, ctx);
  // Mientras no haya archivo ni cuenta, el error se maneja con lo mínimo que ya se sabe.
  const s = { p, ctx, red, guardar: async () => ctx.guardar(p) } as Subida;

  try {
    // Verificar.
    await ctx.etapa("Verificando render, cuenta y VPN", 0.01);
    const { verificarAntesDeSubir } = await import("../marketing/autorizacion");
    await verificarAntesDeSubir(db, pub);
    s.archivo = await verificarRender(pub, red);
    await exigirVpn();
    // Si TikTok ya deja publicar en público lo dice el puente, y este proceso puede no haberle preguntado.
    if (red.id === "tiktok") await cargarAppsPuente();
    let c: CuentaDescifrada = await cuentaLista(pub.cuentaId);
    s.usar = async (fn) => {
      const r = await conCuenta(c, fn);
      c = r.cuenta;
      return r.valor;
    };
    // Lo programado en YouTube se guarda «privado» hasta su hora; si al subir ya pasó, sale público en vez de quedar escondido.
    const programada = red.programar ? pub.programada : null;
    s.meta = { titulo: pub.titulo, descripcion: pub.descripcion, privacidad: programada ? "publico" : pub.privacidad as Privacidad, programada, opciones: p.opciones };
    await db.publicacion.update({ where: { id: pub.id }, data: { estado: "subiendo", trabajoId, error: null } });

    await subirYPublicar(s, pub.id);
    await ponerMiniatura(s);
    return await cerrarPublicacion(s, pub.id);
  } catch (e) {
    return manejarError(e, s, pub.id);
  }
}

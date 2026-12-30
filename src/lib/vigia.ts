/**
 * «En línea»: Geeper abre cada tanto las páginas de la persona y avisa si una deja de abrir. La idea (reintentar antes
 * de avisar, avisar sólo al cambiar de estado y mirar el vencimiento del certificado) es de Uptime Kuma (louislam, MIT);
 * sin su código. Aquí lo puro, que también usa la pantalla; la red y el disco, en vigia-disco.ts.
 */
import { z } from "zod";
import type { Aviso } from "./avisos";

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
/** Una falla suelta no es una caída: se vuelve a probar al minuto y se avisa a la tercera. */
export const FALLOS_PARA_AVISAR = 3;
const CADA_BIEN = 5 * MINUTO;
const CADA_DUDOSA = MINUTO;
const DIAS_CERTIFICADO = 14;
const DIAS_GUARDADOS = 30;
const ULTIMAS = 30;
/** Cuánto sigue en la campana que una página volvió. */
const AVISAR_VUELTA = 2 * DIA;

export type Motivo = "http" | "tiempo" | "direccion" | "certificado" | "conexion";
export interface Lectura { ok: boolean; ms: number; codigo?: number; motivo?: Motivo; certVence?: string }

const Fecha = z.string();
export const EstadoPagina = z.object({
  estado: z.enum(["bien", "dudosa", "caida"]),
  revisada: Fecha,
  fallos: z.number().int(),
  /** Primera falla de la racha actual. */
  desde: Fecha.optional(),
  /** La última caída que ya terminó. */
  volvio: z.object({ desde: Fecha, hasta: Fecha }).optional(),
  ms: z.number().optional(),
  codigo: z.number().optional(),
  motivo: z.enum(["http", "tiempo", "direccion", "certificado", "conexion"]).optional(),
  certVence: Fecha.optional(),
  /** Si abrió, en las últimas revisiones. */
  ultimas: z.array(z.boolean()),
  /** Por día (AAAA-MM-DD): [veces que abrió, veces que se miró]. */
  dias: z.record(z.string(), z.tuple([z.number(), z.number()])),
});
export type EstadoPagina = z.infer<typeof EstadoPagina>;

export interface PaginaVigilada { url: string; nombre: string; propia: boolean; estado: EstadoPagina | null }
export interface Vigia { activa: boolean; paginas: PaginaVigilada[] }

/** Perfiles y chats: son de la red social, no de la persona, y además piden iniciar sesión. */
const AJENAS = /(^|\.)(wa\.me|whatsapp\.com|instagram\.com|facebook\.com|fb\.com|tiktok\.com|youtube\.com|youtu\.be|linkedin\.com|x\.com|twitter\.com|t\.me|linktr\.ee|github\.com)$/i;

/** La dirección lista para vigilar, o null si no es una página (vacía, «-», un correo) o es de una red social. */
export function direccionVigilable(texto: string): string | null {
  const t = texto.trim();
  if (!t || /\s|^[^/]*@/.test(t)) return null;
  const url = /^[a-z][a-z\d+.-]*:/i.test(t) ? t : `https://${t}`;
  if (!URL.canParse(url)) return null;
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !u.hostname.includes(".") || AJENAS.test(u.hostname)) return null;
  u.hash = "";
  return u.href;
}

export function toca(e: EstadoPagina | null | undefined, ahora: number): boolean {
  if (!e) return true;
  const pasado = ahora - Date.parse(e.revisada);
  // Un reloj que se atrasó no deja una página sin mirar.
  return pasado < 0 || pasado >= (e.estado === "dudosa" ? CADA_DUDOSA : CADA_BIEN) - 5_000;
}

export function siguienteEstado(antes: EstadoPagina | null | undefined, l: Lectura, ahora: Date): EstadoPagina {
  const iso = ahora.toISOString();
  const hoy = iso.slice(0, 10);
  const limite = new Date(ahora.getTime() - DIAS_GUARDADOS * DIA).toISOString().slice(0, 10);
  const [abrio, miradas] = antes?.dias[hoy] ?? [0, 0];
  const base = {
    revisada: iso,
    ultimas: [...(antes?.ultimas ?? []), l.ok].slice(-ULTIMAS),
    dias: { ...Object.fromEntries(Object.entries(antes?.dias ?? {}).filter(([d]) => d > limite)), [hoy]: [abrio + (l.ok ? 1 : 0), miradas + 1] as [number, number] },
    codigo: l.codigo,
    certVence: l.certVence ?? antes?.certVence,
  };
  if (l.ok) {
    const volvio = antes?.estado === "caida" && antes.desde ? { desde: antes.desde, hasta: iso } : antes?.volvio;
    return { ...base, estado: "bien", fallos: 0, ms: l.ms, volvio };
  }
  const fallos = (antes?.fallos ?? 0) + 1;
  return { ...base, estado: fallos >= FALLOS_PARA_AVISAR ? "caida" : "dudosa", fallos, desde: antes?.desde ?? iso, motivo: l.motivo, volvio: antes?.volvio };
}

/** De cada 100 veces que se miró en 30 días, cuántas abrió. Hacia abajo: 99,96 no se muestra como 100. */
export function porcentaje(e: EstadoPagina): number {
  const [abrio, total] = Object.values(e.dias).reduce(([a, b], [c, d]) => [a + c, b + d], [0, 0]);
  return total ? Math.floor((abrio / total) * 1000) / 10 : 100;
}

/** Días que le quedan al certificado, sólo cuando ya hay que ocuparse. */
export function certificadoPorVencer(e: EstadoPagina, ahora: number): number | null {
  if (!e.certVence) return null;
  const dias = Math.floor((Date.parse(e.certVence) - ahora) / DIA);
  return dias <= DIAS_CERTIFICADO ? Math.max(0, dias) : null;
}

export type DecirVigia = (clave: "paginaCaida" | "paginaVolvio" | "paginaCertificado", datos: { nombre: string; minutos: number; dias: number }) => string;

/** Los avisos de la campana. El id lleva la fecha del suceso: cada caída se avisa una sola vez. */
export function avisosDeVigia(v: Vigia, ahora: number, decir: DecirVigia): Aviso[] {
  if (!v.activa) return [];
  return v.paginas.flatMap(({ url, nombre, estado: e }) => {
    if (!e) return [];
    const enlace = "/sistema#sistema-en-linea";
    const lista: Aviso[] = [];
    if (e.estado === "caida" && e.desde) {
      lista.push({ id: `vigia:cae:${url}:${e.desde}`, tipo: "error", texto: decir("paginaCaida", { nombre, minutos: 0, dias: 0 }), fecha: e.desde, enlace });
    } else if (e.volvio && ahora - Date.parse(e.volvio.hasta) < AVISAR_VUELTA) {
      const minutos = Math.max(1, Math.round((Date.parse(e.volvio.hasta) - Date.parse(e.volvio.desde)) / MINUTO));
      lista.push({ id: `vigia:vuelve:${url}:${e.volvio.hasta}`, tipo: "ok", texto: decir("paginaVolvio", { nombre, minutos, dias: 0 }), fecha: e.volvio.hasta, enlace });
    }
    const dias = certificadoPorVencer(e, ahora);
    if (dias !== null) lista.push({ id: `vigia:certificado:${url}:${e.certVence}`, tipo: "error", texto: decir("paginaCertificado", { nombre, minutos: 0, dias }), fecha: null, enlace });
    return lista;
  });
}

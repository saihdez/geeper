/**
 * Lee de cada red las cifras de los videos publicados en los últimos 90 días y las guarda
 * (PUBLICAR.md §14). Sólo red y CPU: no pasa por la cola ni por el candado de la tarjeta de video.
 *
 * - El worker lo llama cada tanto y sólo lee si pasaron 6 h desde la última vez (`refrescarSiToca`).
 * - «Actualizar números» lo llama al momento (con un mínimo de minutos entre una y otra).
 * - Cada cuenta va por separado: si una falla (permiso vencido, cuota, red caída), las demás siguen.
 * - Con el VPN requerido y caído no se sale a internet: se prueba la vuelta siguiente.
 * - Al terminar avisa a la consola Dimerso (el envío ya junta avisos seguidos).
 * - Los errores pasan por `tapar`: nunca se guarda ni se muestra un token.
 */
import { db } from "@/lib/db";
import { avisarCambioDeCampanas } from "../consola-dimerso/enviar";
import { conCuenta, cuentaLista } from "../redes/cuentas";
import { obtenerRed } from "../redes/index";
import { verificarSalida } from "../redes/salida";
import { tapar } from "../redes/secretos";
import { ErrorRed } from "../redes/tipos";
import { mezclarDeRed, type FilaCifras } from "@/lib/estadisticas/cifras";

export const CADA_MS = 6 * 60 * 60_000;
/** Entre dos «Actualizar números» seguidos: cuida la cuota de las redes. */
export const MINIMO_MANUAL_MS = 5 * 60_000;
export const DIAS_ATRAS = 90;
export const CLAVE = "estadisticas.ultima";

export interface ResultadoCuenta {
  cuenta: string;
  red: string;
  leidas: number;
  error?: string;
  /** Falta un permiso para alguna cifra: hay que reconectar la cuenta. */
  permiso?: string;
}

export interface Refresco {
  cuando: string;
  /** Por qué no se leyó nada (VPN, muy seguido). */
  omitido?: string;
  leidas: number;
  cuentas: ResultadoCuenta[];
}

export async function leerUltimo(): Promise<Refresco | null> {
  const f = await db.sistema.findUnique({ where: { clave: CLAVE } });
  if (!f) return null;
  try {
    return JSON.parse(f.valor) as Refresco;
  } catch {
    return null;
  }
}

async function guardarUltimo(r: Refresco) {
  const valor = JSON.stringify(r);
  await db.sistema.upsert({ where: { clave: CLAVE }, create: { clave: CLAVE, valor }, update: { valor } });
}

const mensaje = (e: unknown) => tapar(e instanceof Error ? e.message : String(e)).slice(0, 300);

/** Lo que ve la persona cuando falla una cuenta: en palabras simples, sin el detalle técnico. */
function enPalabras(e: unknown): string {
  if (e instanceof ErrorRed && e.tipo === "auth") return "El permiso de esta cuenta venció: reconéctala en Cuentas.";
  if (e instanceof ErrorRed && e.tipo === "cuota") return "La red pidió esperar un rato: se vuelve a probar más tarde.";
  return "No se pudo leer esta vez: se vuelve a probar más tarde.";
}

let corriendo: Promise<Refresco> | null = null;

/**
 * Lee y guarda. `ahora` y `salida` se pueden cambiar en las pruebas. Si ya hay una lectura en curso en
 * este proceso, devuelve esa misma.
 */
export function refrescarEstadisticas(op: { ahora?: Date; salida?: () => Promise<{ ok: boolean; detalle: string }> } = {}): Promise<Refresco> {
  corriendo ??= leer(op).finally(() => {
    corriendo = null;
  });
  return corriendo;
}

async function leer(op: { ahora?: Date; salida?: () => Promise<{ ok: boolean; detalle: string }> }): Promise<Refresco> {
  const ahora = op.ahora ?? new Date();
  const base: Refresco = { cuando: ahora.toISOString(), leidas: 0, cuentas: [] };
  const vpn = await (op.salida ?? (() => verificarSalida()))();
  if (!vpn.ok) {
    const r = { ...base, omitido: `Sin conexión segura (VPN): ${vpn.detalle}` };
    await guardarUltimo(r);
    return r;
  }
  const desde = new Date(ahora.getTime() - DIAS_ATRAS * 86_400_000);
  const pubs = await db.publicacion.findMany({
    where: {
      estado: "publicada",
      idExterno: { not: null },
      OR: [{ publicadaEn: { gte: desde } }, { publicadaEn: null, actualizado: { gte: desde } }],
    },
    select: {
      id: true, idExterno: true, cuentaId: true, actualizado: true, publicadaEn: true,
      vistas: true, meGusta: true, comentarios: true, compartidos: true, estadisticasFuente: true, estadisticasMedidas: true,
      cuenta: { select: { red: true, usuario: true, alias: true, estado: true, scopes: true } },
    },
  });
  const porCuenta = new Map<string, typeof pubs>();
  for (const p of pubs) porCuenta.set(p.cuentaId, [...(porCuenta.get(p.cuentaId) ?? []), p]);

  for (const [cuentaId, lista] of porCuenta) {
    const info = lista[0]!.cuenta;
    const res: ResultadoCuenta = { cuenta: info.alias?.trim() || info.usuario, red: info.red, leidas: 0 };
    base.cuentas.push(res);
    let red;
    try {
      red = obtenerRed(info.red);
    } catch {
      continue;
    }
    if (!red.estadisticas) continue;
    res.permiso = red.permisoEstadisticas?.(info.scopes) ?? undefined;
    if (info.estado !== "conectada") {
      res.error = "Esta cuenta no está conectada: reconéctala en Cuentas para leer sus números.";
      continue;
    }
    try {
      const c = await cuentaLista(cuentaId);
      const ids = lista.map((p) => p.idExterno!).filter(Boolean);
      const { valor: cifras } = await conCuenta(c, (cc) => red.estadisticas!(cc, ids));
      for (const p of lista) {
        const leido = cifras.get(p.idExterno!);
        if (!leido) continue;
        const actual: FilaCifras = { vistas: p.vistas, meGusta: p.meGusta, comentarios: p.comentarios, compartidos: p.compartidos, estadisticasFuente: p.estadisticasFuente, estadisticasMedidas: p.estadisticasMedidas };
        const nuevo = mezclarDeRed(actual, leido, ahora);
        const otroId = leido.idExterno && leido.idExterno !== p.idExterno ? leido.idExterno : null;
        if (!nuevo && !otroId) continue;
        await db.publicacion.update({
          where: { id: p.id },
          // `actualizado` cambia con cada guardado: la fecha de publicada se fija antes de perderla.
          data: { ...(nuevo ?? {}), ...(otroId ? { idExterno: otroId } : {}), publicadaEn: p.publicadaEn ?? p.actualizado },
        });
        if (nuevo) res.leidas++;
      }
      base.leidas += res.leidas;
    } catch (e) {
      res.error = enPalabras(e);
      console.warn(`[estadísticas] ${info.red}: ${mensaje(e)}`);
    }
  }
  await guardarUltimo(base);
  if (base.leidas) avisarCambioDeCampanas();
  return base;
}

/** Si la última se omitió (VPN caído), se vuelve a probar antes. */
export const REINTENTO_OMITIDO_MS = 30 * 60_000;

/** Para el worker: lee sólo si pasaron 6 h desde la última vez (30 min si la anterior se omitió). */
export async function refrescarSiToca(ahora = new Date()): Promise<Refresco | null> {
  const u = await leerUltimo();
  if (u && ahora.getTime() - Date.parse(u.cuando) < (u.omitido ? REINTENTO_OMITIDO_MS : CADA_MS)) return null;
  return refrescarEstadisticas({ ahora });
}

/** Para «Actualizar números»: lee al momento salvo que la última vez haya sido hace muy poco. */
export async function refrescarAhora(ahora = new Date()): Promise<Refresco> {
  const u = await leerUltimo();
  if (u && !u.omitido && ahora.getTime() - Date.parse(u.cuando) < MINIMO_MANUAL_MS) return { ...u, omitido: "Ya se leyeron hace un momento: prueba en unos minutos." };
  return refrescarEstadisticas({ ahora });
}

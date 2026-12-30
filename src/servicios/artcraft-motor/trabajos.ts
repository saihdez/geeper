/**
 * Los pedidos de ArtCraft en la cola de Geeper: cada uno es un trabajo «artcraft.generar» sin proyecto, que
 * espera su turno de la tarjeta como cualquier otro y se ve en «Trabajos». El id del trabajo es el que
 * ArtCraft usa para preguntar cómo va. Quitar el fondo es otro tipo, «artcraft.fondo», que va con el
 * procesador y no espera a la tarjeta.
 */
import { cancelar, encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import type { TrabajoMotor } from "./api";
import { Plan } from "./catalogo";
import type { NivelLiviano, PedidoFoto3d } from "@/lib/foto3d-catalogo";
import type { FondoNuevo } from "./generar";

export const TIPO_ARTCRAFT = "artcraft.generar" as const;
export const TIPO_FONDO = "artcraft.fondo";
/** Una voz de Kokoro o un sonido ya hecho: van con el procesador, así que no esperan a la tarjeta. */
export const TIPO_VOZ = "artcraft.voz" as const;
const TIPOS_PLAN = [TIPO_ARTCRAFT, TIPO_VOZ];
/** Un modelo 3D desde una foto (foto3d.ts): ComfyUI, con toda la tarjeta. */
export const TIPO_FOTO3D = "foto3d.crear" as const;
export const TIPOS_MOTOR = [...TIPOS_PLAN, TIPO_FONDO, TIPO_FOTO3D];
/** La versión liviana de un modelo 3D (liviano3d.ts): sólo se pide desde Geeper, ArtCraft no la ve. */
export const TIPO_LIVIANO = "modelo3d.liviano" as const;
/** Varias fotos a la vez (fotos-lote.ts): tampoco la ve ArtCraft. */
export const TIPO_LOTE = "fotos.lote" as const;
export const TIPOS_ESTUDIO = [...TIPOS_MOTOR, TIPO_LIVIANO, TIPO_LOTE];

/** En qué fila va un plan: la voz de Kokoro, los sonidos y mejorar un audio en la del procesador; lo demás espera la tarjeta. */
export const tipoDelPlan = (plan: Plan): typeof TIPO_ARTCRAFT | typeof TIPO_VOZ =>
  plan.clase === "audio" && (plan.modo === "sonido" || plan.modo === "mejorar" || (plan.modo === "voz" && (plan.motorVoz ?? "kokoro") === "kokoro")) ? TIPO_VOZ : TIPO_ARTCRAFT;

/** Lo que ArtCraft vuelve a ver al abrirse: los de la última semana. Los más viejos ya los cerró. */
const DIAS_A_LA_VISTA = 7;
const MAX_A_LA_VISTA = 200;

type Fila = { id: string; tipo?: string; estado: string; etapa: string; progreso: number; error: string | null; payload: unknown; resultado: unknown; intentos: number; creado: Date; iniciado: Date | null; terminado: Date | null };
const CAMPOS = { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, resultado: true, intentos: true, creado: true, iniciado: true, terminado: true } as const;

export function comoTrabajoMotor(t: Fila): TrabajoMotor {
  const plan = Plan.safeParse((t.payload as { plan?: unknown } | null)?.plan);
  const r = (t.resultado ?? {}) as { medios?: unknown; lote?: unknown };
  return {
    id: t.id,
    ...(t.tipo === TIPO_FONDO ? { tipo: "fondo" as const } : t.tipo === TIPO_FOTO3D ? { tipo: "objeto3d" as const } : {}),
    estado: t.estado,
    etapa: t.etapa,
    progreso: t.progreso,
    error: t.error,
    plan: plan.success ? plan.data : null,
    medios: Array.isArray(r.medios) ? r.medios.filter((m): m is string => typeof m === "string") : [],
    lote: typeof r.lote === "string" ? r.lote : undefined,
    intentos: t.intentos,
    creado: t.creado,
    iniciado: t.iniciado,
    terminado: t.terminado,
  };
}

export async function listarTrabajos(): Promise<TrabajoMotor[]> {
  const desde = new Date(Date.now() - DIAS_A_LA_VISTA * 86_400_000);
  const filas = await db.trabajo.findMany({ where: { tipo: { in: TIPOS_MOTOR }, creado: { gte: desde } }, select: CAMPOS, orderBy: { creado: "desc" }, take: MAX_A_LA_VISTA });
  return filas.map(comoTrabajoMotor);
}

export async function leerTrabajo(id: string): Promise<TrabajoMotor | null> {
  const t = await db.trabajo.findFirst({ where: { id, tipo: { in: TIPOS_MOTOR } }, select: CAMPOS });
  return t ? comoTrabajoMotor(t) : null;
}

/** El trabajo de la última hora que ya se creó con esa clave, si hay. */
async function yaPedido(tipos: string[], idempotencia: string): Promise<string | null> {
  const recientes = await db.trabajo.findMany({ where: { tipo: { in: tipos }, creado: { gte: new Date(Date.now() - 3_600_000) } }, select: { id: true, payload: true }, orderBy: { creado: "desc" }, take: 50 });
  return recientes.find((t) => (t.payload as { idempotencia?: unknown } | null)?.idempotencia === idempotencia)?.id ?? null;
}

/**
 * Pone el pedido en la cola. ArtCraft manda una clave por pedido y puede repetirlo si no le llegó la
 * respuesta: con la misma clave se devuelve el trabajo que ya existe, no otro.
 */
/**
 * `herramienta`: la página de Geeper que lo pidió («angulos», «tablero»…), para que cada una muestre lo suyo.
 * ArtCraft no la manda. `que`: lo que pidió la persona con sus palabras, cuando no es el prompt del plan. `accion`: cuál
 * de las acciones listas (acciones-foto.ts).
 */
export async function encolarPlan(plan: Plan, idempotencia: string, herramienta?: string, que?: string, accion?: string): Promise<string> {
  return (await yaPedido(TIPOS_PLAN, idempotencia)) ?? (await encolar(null, tipoDelPlan(plan), { plan, idempotencia, ...(herramienta ? { herramienta } : {}), ...(que ? { que } : {}), ...(accion ? { accion } : {}) })).id;
}

/** Quitar el fondo de una imagen (y poner otro, si viene `poner`); la misma clave devuelve el mismo trabajo. */
export async function encolarFondo(imagen: string, idempotencia: string, herramienta?: string, poner?: FondoNuevo): Promise<string> {
  return (await yaPedido([TIPO_FONDO], idempotencia)) ?? (await encolar(null, TIPO_FONDO, { fondo: { imagen, ...(poner ? { poner } : {}) }, idempotencia, ...(herramienta ? { herramienta } : {}) })).id;
}

/** Pasar una foto a 3D; la misma clave devuelve el mismo trabajo. */
export async function encolarFoto3d(foto3d: PedidoFoto3d, idempotencia: string, herramienta?: string): Promise<string> {
  return (await yaPedido([TIPO_FOTO3D], idempotencia)) ?? (await encolar(null, TIPO_FOTO3D, { foto3d, idempotencia, ...(herramienta ? { herramienta } : {}) })).id;
}

/** Hacer la versión liviana de un modelo; la misma clave devuelve el mismo trabajo. */
export async function encolarLiviano(modelo: string, nivel: NivelLiviano, idempotencia: string, herramienta = "liviano"): Promise<string> {
  return (await yaPedido([TIPO_LIVIANO], idempotencia)) ?? (await encolar(null, TIPO_LIVIANO, { liviano: { modelo, nivel }, idempotencia, herramienta })).id;
}

/** Sólo cancela trabajos de ArtCraft y del estudio: desde ArtCraft no se toca el resto de la cola. */
export async function cancelarTrabajo(id: string): Promise<void> {
  const t = await db.trabajo.findFirst({ where: { id, tipo: { in: TIPOS_ESTUDIO } }, select: { estado: true } });
  if (t && ["pendiente", "corriendo", "pausado", "interrumpido"].includes(t.estado)) await cancelar(id);
}

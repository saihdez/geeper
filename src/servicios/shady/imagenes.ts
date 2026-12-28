/**
 * ShadyAI → Imágenes (servidor). Pedir una imagen escribiendo usa el mismo camino que el tablero de ideas:
 * un trabajo «artcraft.generar» en la cola de Geeper (Z-Image por Wan2GP, espera su turno de la tarjeta). Aquí
 * sólo se marca de dónde vino el pedido (`herramienta: "shady-imagenes"`) para poder listar «Tus imágenes».
 * Nada de esto toca la tarjeta: encolar y leer la base no generan nada.
 */
import { z } from "zod";
import { leerPertenencias } from "@/lib/pertenencia";
import { db } from "@/lib/db";
import { promptConElementos } from "@/lib/elementos";
import { Plan } from "../artcraft-motor/catalogo";
import { leerMedio } from "../artcraft-motor/medios";
import { cancelarTrabajo, encolarPlan, TIPOS_MOTOR } from "../artcraft-motor/trabajos";
import { modelosParaComparar, nombreModelo } from "../comparar-imagenes";
import { IdsElementos, referenciasDeElementos } from "../elementos";
import { planDeEstudio } from "../estudio-imagenes";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { FORMATOS, MAX_PEDIDO, type ImagenGuardada, type ListaImagenes, type TrabajoImagen } from "./imagenes-tipos";

export { MAX_PEDIDO, type ImagenGuardada, type ListaImagenes, type TrabajoImagen };

export const HERRAMIENTA_SHADY = "shady-imagenes";
const TERMINADOS = ["hecho", "fallido", "cancelado", "interrumpido"];
const FALLOS = ["fallido", "interrumpido"];

export const PedidoShady = z.object({
  pedido: z.string().trim().min(3, "Escribe qué imagen quieres.").max(MAX_PEDIDO, `Hasta ${MAX_PEDIDO} letras.`),
  formato: z.enum(FORMATOS).default("cuadrada"),
  cantidad: z.union([z.literal(1), z.literal(2), z.literal(4)]).default(1),
  /** Personas, productos y lugares guardados que tienen que salir (elementos.ts). */
  elementos: IdsElementos.default([]),
  /** Dos modelos para el mismo pedido, uno al lado del otro. */
  comparar: z.tuple([z.string(), z.string()]).optional(),
  /** Repetir el mismo envío (doble clic, red lenta) devuelve el mismo trabajo. */
  clave: z.string().uuid(),
});
export type PedidoShady = z.infer<typeof PedidoShady>;

/** Pone el pedido en la cola (no genera nada): devuelve el id del trabajo. */
export async function pedirImagenShady(p: PedidoShady): Promise<string> {
  if (p.comparar) {
    if (p.elementos.length) throw new Error("Para comparar dos modelos, quita los elementos elegidos.");
    const listos = modelosParaComparar().map((m) => m.id);
    if (p.comparar[0] === p.comparar[1] || !p.comparar.every((id) => listos.includes(id))) throw new Error("Elige dos modelos distintos de la lista.");
  }
  const { referencias, grupos } = p.elementos.length ? await referenciasDeElementos(p.elementos) : { referencias: [], grupos: [] };
  const prompt = grupos.length ? promptConElementos(p.pedido, grupos) : p.pedido;
  const plan = await planDeEstudio({ herramienta: "tablero", referencias, prompt, formato: p.formato, cantidad: p.comparar ? 1 : p.cantidad, clave: p.clave });
  // `que`: en «Tus imágenes» se lee lo que escribió la persona, no lo que se le dijo al modelo.
  return encolarPlan(plan.clase === "image" && p.comparar ? { ...plan, comparar: p.comparar } : plan, p.clave, HERRAMIENTA_SHADY, grupos.length ? p.pedido : undefined);
}

type Fila = { id: string; estado: string; etapa: string; progreso: number; error: string | null; payload: unknown; resultado: unknown; creado: Date; iniciado: Date | null; terminado: Date | null };
const CAMPOS = { id: true, estado: true, etapa: true, progreso: true, error: true, payload: true, resultado: true, creado: true, iniciado: true, terminado: true } as const;

/** De una fila de la cola a lo que ve la pantalla. Null si no es un pedido de esa página. */
export function comoTrabajoImagen(f: Fila): TrabajoImagen | null {
  const payload = (f.payload ?? {}) as { herramienta?: unknown; plan?: unknown; que?: unknown; accion?: unknown };
  if (payload.herramienta !== HERRAMIENTA_SHADY && payload.herramienta !== "acciones") return null;
  const plan = Plan.safeParse(payload.plan);
  const r = (f.resultado ?? {}) as { medios?: unknown };
  const medios = Array.isArray(r.medios) ? r.medios.filter((m): m is string => typeof m === "string") : [];
  return {
    id: f.id,
    estado: f.estado,
    etapa: f.etapa,
    progreso: f.progreso,
    error: f.error ? f.error.split("\n")[0]!.slice(0, 300) : null,
    ...(typeof payload.accion === "string" && plan.success && plan.data.clase === "image" ? { accion: payload.accion, origen: plan.data.referencias[0] } : {}),
    pedido: typeof payload.que === "string" ? payload.que : plan.success && plan.data.clase === "image" ? plan.data.prompt : "",
    cantidad: plan.success && plan.data.clase === "image" ? plan.data.comparar?.length ?? plan.data.cantidad : 1,
    ...(plan.success && plan.data.clase === "image" && plan.data.comparar ? { modelos: plan.data.comparar.map(nombreModelo) } : {}),
    medios,
    creado: f.creado.toISOString(),
    iniciado: f.iniciado?.toISOString() ?? null,
    terminado: f.terminado?.toISOString() ?? null,
  };
}

export async function leerTrabajoImagen(id: string): Promise<TrabajoImagen | null> {
  const f = await db.trabajo.findFirst({ where: { id, tipo: { in: [...TIPOS_MOTOR] } }, select: CAMPOS });
  return f ? comoTrabajoImagen(f) : null;
}

const MAX_FILAS = 600;
const MAX_IMAGENES = 200;
const RECIENTE_MS = 30 * 60_000;

/** Lo que sigue en marcha, o falló hace poco. */
function estaALaVista(t: TrabajoImagen, ahora: number): boolean {
  if (!TERMINADOS.includes(t.estado)) return true;
  return FALLOS.includes(t.estado) && ahora - new Date(t.terminado ?? t.creado).getTime() < RECIENTE_MS;
}

/** Las imágenes de un trabajo que siguen en la biblioteca, hasta `max`. */
async function imagenesDe(t: TrabajoImagen, max: number): Promise<ImagenGuardada[]> {
  const imagenes: ImagenGuardada[] = [];
  for (const [i, token] of t.medios.entries()) {
    if (imagenes.length >= max) break;
    const m = await leerMedio(token);
    if (!m || m.clase !== "image" || m.quitado) continue;
    imagenes.push({ token, pedido: t.pedido || (m.prompt ?? ""), ...(t.modelos?.[i] ? { modelo: t.modelos[i] } : {}), ...(t.accion ? { accion: t.accion, origen: t.origen } : {}), ancho: m.ancho ?? null, alto: m.alto ?? null, creado: m.creado, trabajo: t.id });
  }
  return imagenes;
}

/** «Tus imágenes»: las que hizo ShadyAI y siguen en la biblioteca, de la más nueva a la más vieja. */
export async function listarImagenesShady(ahora = Date.now()): Promise<ListaImagenes> {
  const filas = await db.trabajo.findMany({ where: { tipo: { in: [...TIPOS_MOTOR] } }, select: CAMPOS, orderBy: { creado: "desc" }, take: MAX_FILAS });
  const trabajos: TrabajoImagen[] = [];
  const imagenes: ImagenGuardada[] = [];
  for (const f of filas) {
    const t = comoTrabajoImagen(f);
    if (!t) continue;
    if (estaALaVista(t, ahora)) trabajos.push(t);
    if (t.estado === "hecho") imagenes.push(...(await imagenesDe(t, MAX_IMAGENES - imagenes.length)));
  }
  const marcas = leerPertenencias();
  for (const t of trabajos) t.negocioId = marcas.get(`trabajo:${t.id}`) ?? null;
  for (const img of imagenes) {
    const marca = marcas.get(`medio:${img.token}`);
    img.negocioId = marca === undefined ? marcas.get(`trabajo:${img.trabajo}`) ?? null : marca;
  }
  const listo = !revisarWan2gp().falta;
  return { listo, modelos: listo ? modelosParaComparar() : [], trabajos, imagenes };
}

/** Cancela un pedido que todavía no terminó. */
export const cancelarImagenShady = (id: string) => cancelarTrabajo(id);

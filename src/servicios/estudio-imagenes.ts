/**
 * Las herramientas de imagen de Geeper que antes sólo estaban dentro de ArtCraft: quitar el fondo, ángulos y
 * crear desde el tablero de ideas. Usan el mismo motor (artcraft-motor/): lo que se pide entra a la misma cola y
 * lo que sale va a la misma biblioteca, así que se ve también en ArtCraft.
 * - Quitar el fondo: BiRefNet en el procesador (quitar-fondo.ts).
 * - Ángulos y tablero: Qwen Edit con la imagen (o imágenes) de referencia, por la tarjeta.
 */
import { existsSync } from "node:fs";
import { z } from "zod";
import { db } from "@/lib/db";
import { PYTHON_CARAS } from "@/lib/caras";
import { disponibles, IDS_ANGULOS, MAX_REFERENCIAS, Plan, planDeImagen, PedidoInvalido } from "./artcraft-motor/catalogo";
import { ES_TOKEN, leerMedio, type Medio } from "./artcraft-motor/medios";
import { encolarFondo, encolarPlan, TIPO_FONDO, TIPOS_MOTOR } from "./artcraft-motor/trabajos";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { hayModeloFondo } from "@/lib/quitar-fondo";

export const HERRAMIENTAS_IMAGEN = ["fondo", "angulos", "tablero"] as const;
export type HerramientaImagen = (typeof HERRAMIENTAS_IMAGEN)[number];

const token = z.string().regex(ES_TOKEN, "Esa imagen ya no está.");
/** El id de modelo con el que ArtCraft muestra lo hecho desde el tablero (Qwen Edit, o Z-Image sin referencias). */
const MODELO_TABLERO = "nano_banana_pro";

export const FORMATOS_TABLERO = { cuadrada: "square", horizontal: "wide_sixteen_by_nine", vertical: "tall_nine_by_sixteen" } as const;

export const PedidoEstudio = z.discriminatedUnion("herramienta", [
  z.object({ herramienta: z.literal("fondo"), imagen: token, clave: z.string().uuid() }),
  z.object({
    herramienta: z.literal("angulos"),
    imagen: token,
    /** Grados alrededor (negativo: hacia la izquierda), altura de la cámara y qué tan cerca. */
    giro: z.number().int().min(-180).max(180),
    altura: z.number().int().min(-30).max(60),
    cerca: z.union([z.literal(0), z.literal(5), z.literal(10)]),
    /** Algo más que pedir, en palabras de la persona (opcional). */
    detalle: z.string().trim().max(400).default(""),
    clave: z.string().uuid(),
  }),
  z.object({
    herramienta: z.literal("tablero"),
    referencias: z.array(token).max(MAX_REFERENCIAS, `Elige hasta ${MAX_REFERENCIAS} imágenes del tablero.`),
    prompt: z.string().trim().min(1, "Escribe qué quieres crear con esas imágenes.").max(1000),
    formato: z.enum(["cuadrada", "horizontal", "vertical"]).default("cuadrada"),
    cantidad: z.number().int().min(1).max(4).default(1),
    clave: z.string().uuid(),
  }),
]);
export type PedidoEstudio = z.infer<typeof PedidoEstudio>;

/** Qué hay listo para cada herramienta (sin la tarjeta: sólo mira el disco). */
export async function listoParaImagenes() {
  const d = disponibles();
  return {
    fondo: existsSync(PYTHON_CARAS),
    fondoModeloBajado: await hayModeloFondo(),
    /** Wan2GP instalado: con él, Qwen Edit y Z-Image se bajan solos la primera vez. */
    wan2gp: !revisarWan2gp().falta,
    retoque: d.retoque,
    imagen: d.imagen,
  };
}

/** Las medidas de una imagen guardada, para que lo nuevo salga con su misma forma. */
async function medidasDe(tokens: string[]): Promise<Map<string, { ancho?: number; alto?: number }>> {
  const m = new Map<string, { ancho?: number; alto?: number }>();
  for (const t of tokens) {
    const medio = await leerMedio(t);
    if (!medio || medio.clase !== "image" || medio.quitado) throw new Error("Una de las imágenes ya no está: elige otra.");
    m.set(t, { ancho: medio.ancho, alto: medio.alto });
  }
  return m;
}

/** Del pedido de una página al plan de imagen del motor (las mismas reglas que si lo pidiera ArtCraft). */
export async function planDeEstudio(p: Exclude<PedidoEstudio, { herramienta: "fondo" }>, wan2gp = !revisarWan2gp().falta): Promise<Plan> {
  if (!wan2gp) throw new Error("Para crear imágenes falta instalar Wan2GP: Sistema → «Wan2GP (animar escenas)» → «Instalar con un clic».");
  // Con Wan2GP instalado, el modelo que falte se baja solo la primera vez (como en Avatares).
  const d = { ...disponibles(), retoque: true, imagen: true };
  try {
    if (p.herramienta === "angulos") {
      const medidas = await medidasDe([p.imagen]);
      if (!p.giro && !p.altura && !p.cerca) throw new PedidoInvalido("Mueve la cámara antes de crear: gira, sube o acércate.");
      return planDeImagen(
        { model: IDS_ANGULOS[1], prompt: p.detalle || null, image_media_tokens: [p.imagen], adjust_horizontal_angle: p.giro, adjust_vertical_angle: p.altura, adjust_zoom: p.cerca },
        d,
        (t) => medidas.get(t) ?? null,
      );
    }
    const medidas = await medidasDe(p.referencias);
    return planDeImagen(
      { model: MODELO_TABLERO, prompt: p.prompt, image_media_tokens: p.referencias, aspect_ratio: FORMATOS_TABLERO[p.formato], image_batch_count: p.cantidad },
      d,
      (t) => medidas.get(t) ?? null,
    );
  } catch (e) {
    if (e instanceof PedidoInvalido) throw new Error(e.message);
    throw e;
  }
}

/** Pone el pedido en la cola; con la misma clave devuelve el mismo trabajo. */
export async function pedirAlEstudio(p: PedidoEstudio): Promise<string> {
  if (p.herramienta === "fondo") {
    const m = await leerMedio(p.imagen);
    if (!m || m.clase !== "image" || m.quitado) throw new Error("Esa imagen ya no está: elige otra.");
    if (!existsSync(PYTHON_CARAS)) throw new Error("Falta preparar el estudio de esta PC: abre «Sistema» y sigue los pasos.");
    return encolarFondo(p.imagen, p.clave, "fondo");
  }
  return encolarPlan(await planDeEstudio(p), p.clave, p.herramienta);
}

export interface TrabajoEstudio {
  id: string;
  estado: string;
  etapa: string;
  progreso: number;
  error: string | null;
  creado: string;
  /** La imagen de la que partió (fondo y ángulos) o las del tablero. */
  origen: string[];
  /** Lo que pidió, en pocas palabras. */
  que: string;
  medios: string[];
}

const DIAS = 14;

/** Los trabajos recientes de una herramienta, del más nuevo al más viejo. */
export async function trabajosDe(herramienta: HerramientaImagen, limite = 60): Promise<TrabajoEstudio[]> {
  const filas = await db.trabajo.findMany({
    where: { tipo: { in: [...TIPOS_MOTOR] }, creado: { gte: new Date(Date.now() - DIAS * 86_400_000) } },
    select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, resultado: true, creado: true },
    orderBy: { creado: "desc" },
    take: 400,
  });
  const out: TrabajoEstudio[] = [];
  for (const f of filas) {
    const payload = (f.payload ?? {}) as { herramienta?: unknown; plan?: unknown; fondo?: { imagen?: unknown } };
    if (payload.herramienta !== herramienta) continue;
    const r = (f.resultado ?? {}) as { medios?: unknown };
    const medios = Array.isArray(r.medios) ? r.medios.filter((m): m is string => typeof m === "string") : [];
    let origen: string[] = [];
    let que = "";
    if (f.tipo === TIPO_FONDO) {
      origen = typeof payload.fondo?.imagen === "string" ? [payload.fondo.imagen] : [];
      que = "Quitar el fondo";
    } else {
      const plan = Plan.safeParse(payload.plan);
      if (plan.success && plan.data.clase === "image") {
        origen = plan.data.referencias;
        que = plan.data.prompt;
      }
    }
    out.push({ id: f.id, estado: f.estado, etapa: f.etapa, progreso: f.progreso, error: f.error, creado: f.creado.toISOString(), origen, que, medios });
    if (out.length >= limite) break;
  }
  return out;
}

/** Lo que la página muestra de una imagen de la biblioteca. */
export const comoImagen = (m: Medio) => ({ token: m.token, nombre: m.nombre ?? m.prompt ?? "Imagen", ancho: m.ancho ?? null, alto: m.alto ?? null, creado: m.creado, origen: m.origen, motor: m.motor ?? null });

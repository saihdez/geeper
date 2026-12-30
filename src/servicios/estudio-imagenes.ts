/**
 * Las herramientas de imagen de Geeper que antes sólo estaban dentro de ArtCraft: quitar el fondo, ángulos y
 * crear desde el tablero de ideas. Usan el mismo motor (artcraft-motor/): lo que se pide entra a la misma cola y
 * lo que sale va a la misma biblioteca, así que se ve también en ArtCraft.
 * - Quitar el fondo: BiRefNet en el procesador (quitar-fondo.ts).
 * - Cambiar el fondo: el mismo recorte sobre un color o una imagen (procesador), o descrito con palabras (Qwen Edit).
 * - De foto a 3D y Un lugar en 3D: ComfyUI (foto3d.ts), por la tarjeta.
 * - Ángulos y tablero: Qwen Edit con la imagen (o imágenes) de referencia, por la tarjeta.
 */
import { existsSync } from "node:fs";
import { z } from "zod";
import { db } from "@/lib/db";
import { PYTHON_CARAS } from "@/lib/caras";
import { disponibles, IDS_ANGULOS, MAX_REFERENCIAS, Plan, planDeImagen, PedidoInvalido } from "./artcraft-motor/catalogo";
import { ES_TOKEN, leerMedio, type Medio } from "./artcraft-motor/medios";
import { encolarFondo, encolarFoto3d, encolarLiviano, encolarPlan, TIPO_FONDO, TIPO_FOTO3D, TIPO_LIVIANO, TIPO_LOTE, TIPOS_ESTUDIO } from "./artcraft-motor/trabajos";
import { sePuedeAgrandar } from "./agrandar-foto";
import { listoFoto3d } from "@/servicios/foto3d";
import { MODOS_DE_PAGINA, NIVELES_LIVIANO, PedidoFoto3d, type ModoFoto3d } from "@/lib/foto3d-catalogo";
import { revisarWan2gp } from "@/lib/instalar-wan2gp";
import { versionBlender } from "@/lib/blender";
import { hayModeloFondo } from "@/lib/quitar-fondo";
import { accionFoto, faltaAccion, fraseLimpia, IDS_ACCION, instruccionAccion, MAX_TEXTO_ACCION, type FormaAmpliar } from "@/lib/acciones-foto";

export const HERRAMIENTAS_IMAGEN = ["fondo", "angulos", "tablero", "foto3d", "lugar3d", "liviano", "acciones", "lote"] as const;
export type HerramientaImagen = (typeof HERRAMIENTAS_IMAGEN)[number];

const token = z.string().regex(ES_TOKEN, "Esa imagen ya no está.");
/** El id de modelo con el que ArtCraft muestra lo hecho desde el tablero (Qwen Edit, o Z-Image sin referencias). */
const MODELO_TABLERO = "nano_banana_pro";

export const FORMATOS_TABLERO = { cuadrada: "square", horizontal: "wide_sixteen_by_nine", vertical: "tall_nine_by_sixteen" } as const;

export const PedidoEstudio = z.discriminatedUnion("herramienta", [
  z.object({
    herramienta: z.literal("fondo"),
    imagen: token,
    /** Sin `poner`, queda transparente. */
    poner: z.discriminatedUnion("tipo", [
      z.object({ tipo: z.literal("color"), color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Ese color no sirve.") }),
      z.object({ tipo: z.literal("imagen"), imagen: token }),
      z.object({ tipo: z.literal("describir"), texto: z.string().trim().min(1, "Escribe qué fondo quieres.").max(500) }),
    ]).optional(),
    clave: z.string().uuid(),
  }),
  PedidoFoto3d.extend({ herramienta: z.literal("foto3d"), imagen: token, modo: z.enum(MODOS_DE_PAGINA.objeto), clave: z.string().uuid() }),
  PedidoFoto3d.extend({ herramienta: z.literal("lugar3d"), imagen: token, modo: z.enum(MODOS_DE_PAGINA.lugar), clave: z.string().uuid() }),
  z.object({ herramienta: z.literal("liviano"), modelo: token, nivel: z.enum(NIVELES_LIVIANO), clave: z.string().uuid() }),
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
  z.object({
    herramienta: z.literal("acciones"),
    accion: z.enum(IDS_ACCION),
    fotos: z.array(token).min(1, "Elige una foto.").max(MAX_REFERENCIAS),
    texto: z.string().trim().max(MAX_TEXTO_ACCION).default(""),
    opcion: z.string().max(20).optional(),
    /** Lo pintado sobre la foto (acciones de zona). */
    mascara: token.optional(),
    cantidad: z.union([z.literal(1), z.literal(2)]).default(1),
    /** Su nombre en el idioma de la pantalla: es lo que se lee en «Tus imágenes». */
    que: z.string().trim().min(1).max(200),
    clave: z.string().uuid(),
  }),
]);
export type PedidoEstudio = z.infer<typeof PedidoEstudio>;
type PedidoTablero = Extract<PedidoEstudio, { herramienta: "tablero" }>;
type PedidoPlan = Extract<PedidoEstudio, { herramienta: "angulos" }> | (Omit<PedidoTablero, "formato"> & { formato: PedidoTablero["formato"] | null });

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
    foto3d: listoFoto3d(),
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

/**
 * Del pedido de una página al plan de imagen del motor (las mismas reglas que si lo pidiera ArtCraft).
 * `formato: null` (sólo desde aquí): con la misma forma que la imagen de referencia.
 */
export async function planDeEstudio(p: PedidoPlan, wan2gp = !revisarWan2gp().falta): Promise<Plan> {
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
      { model: MODELO_TABLERO, prompt: p.prompt, image_media_tokens: p.referencias, aspect_ratio: p.formato ? FORMATOS_TABLERO[p.formato] : "auto", image_batch_count: p.cantidad },
      d,
      (t) => medidas.get(t) ?? null,
    );
  } catch (e) {
    if (e instanceof PedidoInvalido) throw new Error(e.message);
    throw e;
  }
}

/** Lo que se le pide al modelo para cambiar sólo el fondo (en inglés sigue mejor la parte de no tocar el resto). */
export const promptFondo = (texto: string) =>
  `Replace only the background of this image. New background: ${texto}. Keep the main subject exactly the same: same face, pose, clothes, shape, colors, size and position. Match the light and shadows to the new background.`;

const FALTA_ACCION = { foto: "Elige una foto.", fotos: "Elige al menos dos fotos.", texto: "Escribe la frase que pide esta acción.", zona: "Pinta la parte de la foto que quieres cambiar." };

/** El plan de una acción lista: la instrucción sale del catálogo, nunca de la pantalla. */
export async function planDeAccion(p: Extract<PedidoEstudio, { herramienta: "acciones" }>, wan2gp?: boolean, agrandar = sePuedeAgrandar()): Promise<Plan> {
  const a = accionFoto(p.accion)!;
  const falta = faltaAccion(a, { fotos: p.fotos.length, texto: p.texto, zona: !!p.mascara });
  if (falta) throw new Error(FALTA_ACCION[falta]);
  const fotos = p.fotos.slice(0, a.fotos[1]);
  if (a.modo === "agrandar" && agrandar) {
    await medidasDe(fotos);
    return { clase: "image", modelo: "seedvr2", prompt: p.que, referencias: fotos, resolucion: "1024x1024", cantidad: 1, agrandar: true };
  }
  const base = await planDeEstudio({ herramienta: "tablero", referencias: fotos, prompt: instruccionAccion(a, { opcion: p.opcion, texto: p.texto, fotos: fotos.length }), formato: a.forma ?? null, cantidad: p.cantidad, clave: p.clave }, wan2gp);
  if (base.clase !== "image") return base;
  const frase = fraseLimpia(p.texto);
  const plan = a.rotulo && frase ? { ...base, rotulo: { texto: frase, lugar: a.rotulo } } : base;
  if (!a.modo || a.modo === "agrandar") return plan;
  if (!existsSync(PYTHON_CARAS)) throw new Error("Falta preparar el estudio de esta PC: abre «Sistema» y sigue los pasos.");
  if (a.modo === "zona") {
    await medidasDe([p.mascara!]);
    return { ...plan, zona: { mascara: p.mascara! } };
  }
  return { ...plan, zona: { forma: (p.opcion && a.opciones![p.opcion] ? p.opcion : Object.keys(a.opciones!)[0]) as FormaAmpliar } };
}

/** Pone el pedido en la cola; con la misma clave devuelve el mismo trabajo. */
export async function pedirAlEstudio(p: PedidoEstudio): Promise<string> {
  if (p.herramienta === "fondo") {
    const m = await leerMedio(p.imagen);
    if (!m || m.clase !== "image" || m.quitado) throw new Error("Esa imagen ya no está: elige otra.");
    if (p.poner?.tipo === "describir") {
      const plan = await planDeEstudio({ herramienta: "tablero", referencias: [p.imagen], prompt: promptFondo(p.poner.texto), formato: null, cantidad: 1, clave: p.clave });
      return encolarPlan(plan, p.clave, "fondo", `Otro fondo: ${p.poner.texto}`);
    }
    if (!existsSync(PYTHON_CARAS)) throw new Error("Falta preparar el estudio de esta PC: abre «Sistema» y sigue los pasos.");
    if (p.poner?.tipo === "imagen") await medidasDe([p.poner.imagen]);
    return encolarFondo(p.imagen, p.clave, "fondo", p.poner);
  }
  if (p.herramienta === "foto3d" || p.herramienta === "lugar3d") {
    await medidasDe([p.imagen]);
    if (!listoFoto3d().comfyui) throw new Error("Para pasar fotos a 3D falta instalar ComfyUI: abre «Workflows» y pulsa «Instalar».");
    return encolarFoto3d({ modo: p.modo, imagen: p.imagen, detalle: p.detalle, liviano: p.liviano }, p.clave, p.herramienta);
  }
  if (p.herramienta === "liviano") {
    const m = await leerMedio(p.modelo);
    if (!m || m.clase !== "mesh" || m.quitado) throw new Error("Ese modelo ya no está.");
    if (!(await versionBlender())) throw new Error("Falta Blender: instálalo con un clic en Sistema.");
    return encolarLiviano(p.modelo, p.nivel, p.clave);
  }
  if (p.herramienta === "acciones") return encolarPlan(await planDeAccion(p), p.clave, "acciones", p.que, p.accion);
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
  /** En los de 3D: qué se pidió (cambia cómo se mira el resultado). */
  modo?: ModoFoto3d;
}

const DIAS = 14;
const QUE_FOTO3D: Record<ModoFoto3d, string> = { objeto: "Modelo 3D con colores", forma: "Modelo 3D, sólo la forma", lugar: "Lugar en 3D", lugar360: "Lugar en 3D desde una foto 360°" };

/** Los trabajos recientes de una herramienta, del más nuevo al más viejo. */
export async function trabajosDe(herramienta: HerramientaImagen, limite = 60): Promise<TrabajoEstudio[]> {
  const filas = await db.trabajo.findMany({
    where: { tipo: { in: TIPOS_ESTUDIO }, creado: { gte: new Date(Date.now() - DIAS * 86_400_000) } },
    select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true, resultado: true, creado: true },
    orderBy: { creado: "desc" },
    take: 400,
  });
  const out: TrabajoEstudio[] = [];
  for (const f of filas) {
    const payload = (f.payload ?? {}) as { herramienta?: unknown; plan?: unknown; que?: unknown; fondo?: { imagen?: unknown; poner?: unknown }; foto3d?: unknown; liviano?: { modelo?: unknown }; lote?: { fotos?: string[] } };
    if ((f.tipo === TIPO_LOTE ? "lote" : payload.herramienta) !== herramienta) continue;
    const r = (f.resultado ?? {}) as { medios?: unknown };
    const medios = Array.isArray(r.medios) ? r.medios.filter((m): m is string => typeof m === "string") : [];
    let origen: string[] = [];
    let que = "";
    let modo: ModoFoto3d | undefined;
    if (f.tipo === TIPO_FONDO) {
      origen = typeof payload.fondo?.imagen === "string" ? [payload.fondo.imagen] : [];
      que = payload.fondo?.poner ? "Cambiar el fondo" : "Quitar el fondo";
    } else if (f.tipo === TIPO_FOTO3D) {
      const p = PedidoFoto3d.safeParse(payload.foto3d);
      if (p.success) {
        origen = [p.data.imagen];
        modo = p.data.modo;
        que = QUE_FOTO3D[modo];
      }
    } else if (f.tipo === TIPO_LIVIANO) {
      origen = typeof payload.liviano?.modelo === "string" ? [payload.liviano.modelo] : [];
      que = "Versión liviana";
    } else if (f.tipo === TIPO_LOTE) {
      origen = payload.lote?.fotos ?? [];
    } else {
      const plan = Plan.safeParse(payload.plan);
      if (plan.success && plan.data.clase === "image") {
        origen = plan.data.referencias;
        que = typeof payload.que === "string" ? payload.que : plan.data.prompt;
      }
    }
    out.push({ id: f.id, estado: f.estado, etapa: f.etapa, progreso: f.progreso, error: f.error, creado: f.creado.toISOString(), origen, que, medios, modo });
    if (out.length >= limite) break;
  }
  return out;
}

/** Lo que la página muestra de una imagen de la biblioteca. */
export const comoImagen = (m: Medio) => ({ token: m.token, nombre: m.nombre ?? m.prompt ?? "Imagen", ancho: m.ancho ?? null, alto: m.alto ?? null, creado: m.creado, origen: m.origen, motor: m.motor ?? null });

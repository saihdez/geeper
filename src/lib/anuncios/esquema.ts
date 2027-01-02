/** Datos de una campaña de anuncios (Campana.datos), validados con Zod. Ver docs/ANUNCIOS.md. */
import { z } from "zod";
import { FilaVariante, MAX_FILAS } from "./tabla";
import { IDS_SECCION } from "../paquetes/secciones";
import { IdProducto } from "../productos";
import { BOTONES_CTA, CATEGORIAS_SENSIBLES, IDS_UBICACION, MARCOS, OBJETIVOS, UNIDADES_PRUEBA, VARIABLES_PRUEBA } from "./catalogo";

const claves = <T extends Record<string, unknown>>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];

export const ESTADOS_CAMPANA = ["borrador", "en-revision", "lista", "activa", "archivada"] as const;
export const EstadoCampana = z.enum(ESTADOS_CAMPANA);
export type EstadoCampana = z.infer<typeof EstadoCampana>;

export const IdUbicacion = z.enum(IDS_UBICACION);

export const ResultadoChequeo = z.enum(["pass", "fail", "unknown", "not_applicable"]);
export type ResultadoChequeo = z.infer<typeof ResultadoChequeo>;


const Id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Texto = (max: number) => z.string().max(max).default("");

/**
 * Lo que respondió el producto de Dimerso cuando se le preguntó por una afirmación («Preguntarle a
 * Farol»). `hechos`: ids de los hechos de su ficha que citó; si alguno desaparece de la ficha, la
 * afirmación vuelve a quedar sin aprobar (producto-real.ts).
 */
export const Consulta = z.object({
  estado: z.enum(["respondida", "no_se", "no_existe", "otro"]),
  cuando: z.string().max(40),
  respuesta: Texto(1500),
  hechos: z.array(z.string().max(64)).max(20).default([]),
});
export type Consulta = z.infer<typeof Consulta>;

/** Una afirmación que puede ir en el anuncio, con su prueba. Sólo las aprobadas cuentan como respaldo. */
export const Afirmacion = z.object({
  id: Id,
  /** Hasta 500: cabe tal cual un hecho de la ficha de un producto (content/v1). */
  texto: z.string().max(500),
  prueba: Texto(500),
  aprobada: z.boolean().default(false),
  /** Sin consulta: undefined o null (las campañas guardadas antes no la tienen). */
  consulta: Consulta.nullish(),
});
export type Afirmacion = z.infer<typeof Afirmacion>;

/**
 * El producto al que pertenece una campaña: el id de uno de los repos de la persona (src/lib/productos.ts),
 * que es también su slug en la consola. El campo guardado se sigue llamando `productoDimerso`.
 */
export const ProductoDimerso = IdProducto;
export type ProductoDimerso = IdProducto;

/** Tope del gasto (unidades mayores): en centésimas cabe en el máximo del contrato de la consola. */
export const MAX_GASTO = 10_000_000;

export const Brief = z.object({
  marca: Texto(120),
  /** De qué producto (repo) de la persona es la campaña; null = de ninguno. Lo ve la consola. */
  productoDimerso: ProductoDimerso.nullable().default(null),
  /** De qué negocio de «Mis negocios» es (src/lib/marketing): de ahí salen estilo, cuentas, web y metas. */
  negocioId: z.string().max(60).nullable().default(null),
  /** Qué producto del catálogo de ese negocio vende; null = el negocio en general. */
  productoNegocio: z.string().max(40).nullable().default(null),
  producto: Texto(200),
  objetivo: z.enum(claves(OBJETIVOS)).default("trafico"),
  audiencia: Texto(1000),
  oferta: Texto(600),
  destino: z.union([z.literal(""), z.string().url().max(500)]).default(""),
  /** Botón de la red (lo que se elige en el administrador), aparte del CTA que se dice. */
  botonCta: z.enum(BOTONES_CTA).default("Más información"),
  ubicaciones: z.array(IdUbicacion).default(["youtube-shorts", "tiktok-infeed", "instagram-reels"]),
  categoria: z.enum(claves(CATEGORIAS_SENSIBLES)).default("ninguna"),
  plantilla: Texto(80),
  afirmaciones: z.array(Afirmacion).default([]),
  notas: Texto(2000),
});
export type Brief = z.infer<typeof Brief>;

export const Concepto = z.object({
  productoNegocio: z.string().max(40).optional(),
  destinoProducto: z.string().max(500).optional(),
  id: Id,
  nombre: z.string().min(1).max(80),
  marco: z.enum(claves(MARCOS)).default("ninguno"),
  insight: Texto(600),
  gancho: Texto(200),
  promesa: Texto(300),
  /** Ids de afirmaciones del brief que respaldan el concepto. */
  pruebas: z.array(Id).default([]),
  narrativa: Texto(1500),
  cta: Texto(120),
  objeciones: Texto(600),
  hipotesis: Texto(400),
  /** Lo que se dice: va tal cual a MPT (video_script) al generar el video. */
  guion: Texto(4000),
  /** Ubicación de la que sale el formato del video. */
  principal: IdUbicacion.default("youtube-shorts"),
  /** Vacío = todas las del brief. */
  ubicaciones: z.array(IdUbicacion).default([]),
  proyectoId: z.string().nullable().default(null),
  /** En qué sección de Geeper se hace esta pieza (las plantillas de campaña mezclan varias). */
  seccion: z.enum(IDS_SECCION).default("nuevo-video"),
});
export type Concepto = z.infer<typeof Concepto>;


/** Lo que la persona anotó en un chequeo manual. Clave: `<concepto>:<ubicación>:<chequeo>`. */
export const Manual = z.object({
  estado: ResultadoChequeo,
  evidencia: Texto(500),
  fecha: z.string().max(40).default(""),
});
export type Manual = z.infer<typeof Manual>;

export const Prueba = z.object({
  decision: Texto(400),
  hipotesis: Texto(400),
  variable: z.enum(claves(VARIABLES_PRUEBA)).default("gancho"),
  unidad: z.enum(claves(UNIDADES_PRUEBA)).default("usuario"),
  control: z.string().nullable().default(null),
  tratamientos: z.array(z.string()).default([]),
  metrica: Texto(120),
  guardarrailes: Texto(400),
  /** Tasa de la métrica en el control, en % (p. ej. 1,2 = 1,2 % de clics). */
  tasaBase: z.number().min(0).max(100).nullable().default(null),
  /** Efecto mínimo que vale la pena detectar, relativo, en % (p. ej. 20 = +20 %). */
  efectoMinimo: z.number().min(0).max(1000).nullable().default(null),
  alfa: z.number().min(0.001).max(0.2).default(0.05),
  potencia: z.number().min(0.5).max(0.99).default(0.8),
  /** Unidades por día que recibe cada variante (impresiones, visitas...). */
  volumenDiario: z.number().min(0).nullable().default(null),
  reglaParada: Texto(400),
  /** Lectura: unidades y conversiones por concepto (id), cargadas a mano desde el administrador. */
  resultados: z
    .record(z.string().max(40), z.object({ unidades: z.number().int().min(0).nullable().default(null), conversiones: z.number().int().min(0).nullable().default(null) }))
    .default({}),
  /** ¿Los guardarraíles se mantuvieron? Lo marca la persona. */
  guardarrailesOk: ResultadoChequeo.default("unknown"),
  inicio: z.string().max(40).default(""),
  fin: z.string().max(40).default(""),
  /** Lo que se gastó en la plataforma, en unidades mayores (12,50 = doce con cincuenta). A mano. */
  gasto: z.number().min(0).max(MAX_GASTO).nullable().default(null),
  moneda: z.string().regex(/^[A-Z]{3}$/).default("USD"),
});
export type Prueba = z.infer<typeof Prueba>;

/**
 * Una publicación planeada: qué idea sale, dónde, qué día y a qué hora (hora local de la persona). Es un
 * plan: no sube nada. La subida se programa al publicar el video (docs/PUBLICAR.md).
 */
export const EntradaCalendario = z.object({
  interna: z.boolean().optional(),
  id: Id,
  conceptoId: Id,
  ubicacion: IdUbicacion,
  /** AAAA-MM-DD */
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** HH:MM */
  hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("12:00"),
  /** El texto para publicar (descripción y etiquetas) o lo que hay que hacer ese día. */
  nota: Texto(600),
  hecho: z.boolean().default(false),
  /**
   * «Aprueba la semana» (piloto, src/servicios/marketing/piloto.ts): en qué cuenta y con qué render se publica. El
   * worker lo publica cuando llega la hora; null = sin aprobar.
   */
  aprobada: z
    .object({ cuentaId: z.string().min(1).max(60), renderId: z.string().min(1).max(60), titulo: z.string().max(100), descripcion: z.string().max(5000), en: z.string(), sello: z.string().optional(), instante: z.string().optional(), privacidad: z.string().optional() })
    .nullable()
    .default(null),
  /** La publicación que salió de esta fecha; null = todavía no. */
  publicacionId: z.string().max(60).nullable().default(null),
  /** Si el piloto no pudo publicarla, por qué (en palabras simples). */
  error: Texto(300),
});
export type EntradaCalendario = z.infer<typeof EntradaCalendario>;

/** La nota identifica las tareas de revisión guardadas por versiones anteriores. */
export function esTareaInterna(e: { interna?: boolean; nota?: string }): boolean {
  return !!e.interna || /^Revisión:\s/i.test(e.nota ?? "");
}

/**
 * Lo real del producto de Dimerso de la campaña, de su ficha (content/v1, «Traer lo real»). Los hechos
 * entran como afirmaciones aprobadas (`p-<hecho>`); aquí queda lo demás: lo que no hace (nunca se
 * afirma) y las capturas de sus cuentas de demostración.
 */
export const CapturaProducto = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
  titulo: z.string().max(120),
  descripcion: z.string().max(500),
  tipo: z.enum(["image/png", "image/jpeg", "image/webp"]),
  ancho: z.number().int().min(1),
  alto: z.number().int().min(1),
  /** Ruta relativa a la carpeta de datos si se bajó; vacía si no se pudo. */
  ruta: Texto(300),
});
export type CapturaProducto = z.infer<typeof CapturaProducto>;

export const ProductoReal = z.object({
  producto: ProductoDimerso,
  nombre: z.string().max(80),
  resumen: Texto(1000),
  /** Cuándo el producto armó la ficha y cuándo la trajo Geeper (ISO 8601). */
  generadaEn: z.string().max(40),
  traidaEn: z.string().max(40),
  hechos: z.number().int().min(0).default(0),
  noHace: z.array(z.string().max(200)).max(50).default([]),
  capturas: z.array(CapturaProducto).max(60).default([]),
});
export type ProductoReal = z.infer<typeof ProductoReal>;

export const DatosCampana = z
  .object({
    /** null = nunca se trajo lo real del producto (o la campaña no es de un producto de Dimerso). */
    productoReal: ProductoReal.nullable().default(null),
    brief: Brief.default(Brief.parse({})),
    conceptos: z.array(Concepto).max(30).default([]),
    manuales: z.record(z.string().max(140), Manual).default({}),
    prueba: Prueba.default(Prueba.parse({})),
    /** Tabla de variantes por concepto (id del concepto → filas). Ver tabla.ts. */
    tablas: z.record(z.string().max(40), z.array(FilaVariante).max(MAX_FILAS)).default({}),
    /** El orden en que se va a publicar (plantillas de campaña, docs/ANUNCIOS.md §12). */
    calendario: z.array(EntradaCalendario).max(300).default([]),
  })
  .superRefine((d, ctx) => {
    const ids = d.conceptos.map((c) => c.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hay conceptos con el mismo id" });
    const afs = d.brief.afirmaciones.map((a) => a.id);
    if (new Set(afs).size !== afs.length) ctx.addIssue({ code: "custom", message: "Hay afirmaciones con el mismo id" });
  });
export type DatosCampana = z.infer<typeof DatosCampana>;

export function datosVacios(): DatosCampana {
  return DatosCampana.parse({});
}

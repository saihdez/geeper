/**
 * El marketing de cada negocio de «Mis negocios»: qué vende (catálogo), qué quiere lograr (plan y metas), en
 * qué cuentas publica, cuál es su web, si es un cliente y cómo trabaja el piloto. Es el eje del que cuelgan
 * sus campañas (`brief.negocioId`). Pura: sin disco ni red (disco.ts guarda `<datos>/marketing/<id>.json`).
 *
 * Todo tiene valor por defecto: un negocio sin archivo es un negocio con el marketing vacío. Las cifras de
 * las metas las pone la persona: Geeper no inventa cuánto debería vender nadie.
 */
import { z } from "zod";
import { IDS_UBICACION } from "../anuncios/catalogo";
import { ProductoDimerso } from "../anuncios/esquema";

export const VERSION_MARKETING = 1;
const Texto = (max: number) => z.string().trim().max(max).default("");
const Id = z.string().regex(/^[a-z0-9-]{1,40}$/);
const Url = z.union([z.literal(""), z.string().trim().url().max(500)]).default("");

/** Algo que el negocio afirma de un producto, con de dónde sale (la revisión pide la prueba). */
export const AfirmacionProducto = z.object({
  id: Id,
  texto: z.string().trim().min(1).max(300),
  fuente: Texto(300),
});

/** Un producto o servicio que el negocio quiere vender. */
export const Producto = z.object({
  id: Id,
  nombre: z.string().trim().min(1).max(80),
  /** Qué es, en una frase. */
  que: Texto(300),
  /** Para quién es (su público, si no es el del negocio). */
  paraQuien: Texto(300),
  /** Tal como se dice en los anuncios («₡12 000», «desde $9 al mes»); vacío = no se menciona. */
  precio: Texto(60),
  /** A dónde lleva el anuncio de este producto; vacío = el enlace del negocio. */
  enlace: Url,
  afirmaciones: z.array(AfirmacionProducto).max(20).default([]),
  /** false = no se promociona por ahora (agotado, temporada…). */
  activo: z.boolean().default(true),
});
export type Producto = z.infer<typeof Producto>;

export const METRICAS_META = {
  ventas: "Ventas",
  reservas: "Reservas",
  clientes: "Clientes nuevos",
  mensajes: "Mensajes o consultas",
  clics: "Clics al enlace",
  seguidores: "Seguidores nuevos",
  vistas: "Vistas",
} as const;
export type MetricaMeta = keyof typeof METRICAS_META;

/** Una meta del mes: «40 reservas al mes». `actual` lo anota la persona o llega de results/v1. */
export const Meta = z.object({
  id: Id,
  metrica: z.enum(Object.keys(METRICAS_META) as [MetricaMeta, ...MetricaMeta[]]),
  /** Cuánto por mes. */
  objetivo: z.number().int().min(1).max(100_000_000),
  /** De qué producto (id del catálogo); null = del negocio entero. */
  producto: Id.nullable().default(null),
  /** Lo logrado en el mes en curso y de qué mes es (AAAA-MM); otro mes = vuelve a empezar. */
  actual: z.number().int().min(0).max(100_000_000).nullable().default(null),
  mes: z.string().regex(/^\d{4}-\d{2}$/).nullable().default(null),
});
export type Meta = z.infer<typeof Meta>;

export const Plan = z.object({
  metas: z.array(Meta).max(12).default([]),
  /** Cuántas publicaciones por semana en cada red (lo que el piloto intenta cumplir). */
  porSemana: z.number().int().min(0).max(28).default(3),
  /** Dónde publica; vacío = las redes de «Tu negocio». */
  ubicaciones: z.array(z.enum(IDS_UBICACION)).max(10).default([]),
  /** Temas que se repiten («cómo se usa», «clientes contentos», «detrás de escena»). */
  pilares: z.array(z.string().trim().min(1).max(80)).max(8).default([]),
  /** Hora de publicar por defecto (HH:MM); vacío = la que recomienda cada red. */
  hora: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]).default(""),
});
export type Plan = z.infer<typeof Plan>;

export const ESTADOS_CLIENTE = ["prospecto", "activo", "pausado", "terminado"] as const;

/** Si el negocio es de un cliente (p. ej. una pyme que usa Farol) y no de Dimerso. */
export const Cliente = z.object({
  /** Quién es el contacto y cómo se le escribe. Datos de una persona real: no salen de la PC. */
  contacto: Texto(120),
  /** Id del espacio del cliente en Farol, para cruzar pedidos y resultados por la consola. */
  espacioFarol: Texto(80),
  estado: z.enum(ESTADOS_CLIENTE).default("prospecto"),
  /** Qué se le hace: lo que se acordó (no es una factura). */
  servicios: z.array(z.enum(["campanas", "web", "videos"])).max(3).default([]),
  notas: Texto(1000),
});
export type Cliente = z.infer<typeof Cliente>;

/** La web principal del negocio: a dónde llevan sus campañas. */
export const WebNegocio = z.object({
  /** Id de una web de «Webs»; null = ninguna hecha en Geeper. */
  id: z.string().max(80).nullable().default(null),
  /** Dirección pública (la de Netlify o la propia); vacío = todavía no está en internet. */
  url: Url,
  /** Sitio de Netlify al que se publica con un botón (sólo con GEEPER_NETLIFY_TOKEN). */
  sitioNetlify: Texto(80),
  publicada: z.string().nullable().default(null),
});

export const MarketingNegocio = z.object({
  version: z.literal(VERSION_MARKETING).default(VERSION_MARKETING),
  /** Si el negocio es uno de los productos de Dimerso: así sus campañas viajan a la consola con su slug. */
  productoDimerso: ProductoDimerso.nullable().default(null),
  tipo: z.enum(["propio", "cliente"]).default("propio"),
  cliente: Cliente.default(Cliente.parse({})),
  catalogo: z.array(Producto).max(60).default([]),
  plan: Plan.default(Plan.parse({})),
  /** Ids de las cuentas de redes (Cuentas) de este negocio: al publicar sus videos vienen elegidas. */
  cuentas: z.array(z.string().max(60)).max(20).default([]),
  web: WebNegocio.default(WebNegocio.parse({})),
  piloto: z
    .object({
      /** Apagado, el worker no publica solo lo aprobado de sus campañas (lo demás sigue igual). Nunca genera sin un sí. */
      activo: z.boolean().default(true),
    })
    .default({ activo: true }),
});
export type MarketingNegocio = z.infer<typeof MarketingNegocio>;

export const marketingVacio = (): MarketingNegocio => MarketingNegocio.parse({});

/** Una meta vale para el mes en curso; la de otro mes se ve sin avance. */
export function avanceMeta(m: Meta, mesActual: string): { actual: number | null; porcentaje: number | null } {
  const actual = m.mes === mesActual ? m.actual : null;
  return { actual, porcentaje: actual === null ? null : Math.min(100, Math.round((actual / m.objetivo) * 100)) };
}

/** Qué le falta al marketing del negocio para que el piloto rinda; frases cortas, en orden. */
export function faltaDelMarketing(m: MarketingNegocio, negocio: { enlace: string; redes: string[] }): string[] {
  const falta: string[] = [];
  if (!m.catalogo.some((p) => p.activo)) falta.push("Agrega lo que vendes en «Qué vendes».");
  else if (!m.catalogo.some((p) => p.activo && p.precio.trim())) falta.push("Pon el precio o la oferta de lo que vendes (por ejemplo «demostración gratis»): sin eso, las campañas no tienen qué ofrecer.");
  if (!negocio.enlace || negocio.enlace === "-") falta.push("Falta a dónde llevar a la gente (el enlace del negocio).");
  if (!m.plan.ubicaciones.length && !negocio.redes.length) falta.push("Elige en qué redes publica.");
  if (!m.cuentas.length) falta.push("Conecta y elige las cuentas de este negocio para publicar.");
  if (!m.plan.metas.length) falta.push("Pon al menos una meta del mes para saber si va bien.");
  return falta;
}

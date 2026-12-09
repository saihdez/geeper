// Copia verificada del contrato de la consola Dimerso: ~/dev/dimerso/platform/consola,
// packages/contrato/src/contenido.ts en el commit 96b4166 (rama feat/contenido-geeper). No la edites aquí: cambia el
// original y vuelve a copiarlo tal cual (sólo el import de ./campanas va sin «.ts»). tests/consola-dimerso.test.ts lo compara.

/**
 * Contenido real de cada producto para Geeper (content/v1): hechos, capturas y preguntas.
 *
 * Para qué: que los videos y las campañas que arma Geeper sólo digan lo que el producto de verdad
 * hace. Geeper no inventa: afirma lo que el producto publica aquí, y si le falta un dato, lo pregunta.
 * Si el producto no lo sabe o no existe, la afirmación no se usa.
 *
 * Camino (la consola es el centro; Geeper corre en una PC y no se le puede llamar desde afuera):
 *
 *     Geeper ──firma consola:<amb>──▶ Consola ──firma <producto>:<amb>──▶ Producto
 *
 * - Geeper llama a la consola en {@link RUTAS_CONTENIDO_GEEPER}, firmado con su secreto de entrada
 *   (el mismo de campaigns/v1), actor {@link ACTOR_GEEPER}.
 * - La consola reenvía al adaptador console/v1 del producto en {@link RUTAS_CONTENIDO_PRODUCTO},
 *   firmado con el secreto de ese producto, actor = el mismo de Geeper. Anota cada pedido en la
 *   bitácora. Si el producto no publica `content.facts` en su manifest, responde 404 `not_supported`.
 * - Preguntar es POST (lleva motivo {@link MOTIVO_PREGUNTA} e Idempotency-Key) pero no cambia nada en
 *   el producto.
 *
 * Reglas para el producto (no negociables):
 * - Sólo hechos verificables en el producto tal como está en producción hoy. Nada de planes futuros,
 *   cifras de marketing sin fuente ni comparaciones con otros.
 * - Capturas sólo de cuentas de demostración: nunca datos de clientes reales (nombres, correos,
 *   montos, documentos). `datosDeDemo` debe ser true; la consola rechaza las que no lo son.
 * - Si no sabe la respuesta: `no_se`. Si lo que se pregunta no existe en el producto: `no_existe`.
 *   Nunca una respuesta aproximada.
 * - `respondida` siempre cita al menos un hecho de la ficha: la respuesta resume hechos, no agrega.
 *
 * Lecturas abiertas (campos nuevos se ignoran); escrituras estrictas. Sumar campos opcionales o
 * valores de enum es un cambio menor (1.x).
 */
import { z } from "zod";

import { ACTOR_GEEPER } from "./campanas";

export const VERSION_CONTENIDO = "1.0";

/** Operación que el producto publica en su manifest cuando implementa este contrato. */
export const OPERACION_CONTENIDO = "content.facts";

/** En el adaptador del producto, relativas a su prefijo console/v1. */
export const RUTAS_CONTENIDO_PRODUCTO = {
  ficha: { metodo: "GET", ruta: "/content/facts" },
  pregunta: { metodo: "POST", ruta: "/content/questions" },
  captura: { metodo: "GET", ruta: "/content/screenshots/{id}" },
} as const;

/** En la consola, para Geeper. `{producto}` es el slug de productos.json. */
export const RUTAS_CONTENIDO_GEEPER = {
  ficha: { metodo: "GET", ruta: "/api/content/v1/{producto}/facts" },
  pregunta: { metodo: "POST", ruta: "/api/content/v1/{producto}/questions" },
  captura: { metodo: "GET", ruta: "/api/content/v1/{producto}/screenshots/{id}" },
} as const;

export { ACTOR_GEEPER };
export const MOTIVO_PREGUNTA = { codigo: "contenido", texto: "Pregunta de Geeper sobre el producto" } as const;

export const MAXIMO_HECHOS = 300;
export const MAXIMO_CAPTURAS = 60;
export const MAXIMO_BYTES_FICHA = 512 * 1024;
export const MAXIMO_BYTES_CAPTURA = 5 * 1024 * 1024;
export const TIPOS_DE_CAPTURA = ["image/png", "image/jpeg", "image/webp"] as const;

const fecha = z.iso.datetime({ offset: true });
const id = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);
const https = z.url({ protocol: /^https$/ });

function enumAbierto<const T extends readonly [string, ...string[]]>(valores: T) {
  return z.enum(valores).or(z.string().transform(() => "otro" as const));
}

/** De qué trata el hecho; sirve para ordenar y para que Geeper sepa qué pedir. */
export const TEMAS_DE_HECHO = ["funcion", "precio", "plan", "integracion", "requisito", "limite", "cifra", "otro"] as const;
/** De dónde sale: algo que se ve en pantalla, la documentación, un dato medido o una política. */
export const TIPOS_DE_FUENTE = ["pantalla", "documentacion", "dato", "politica", "otro"] as const;

export const hecho = z.object({
  id,
  /** Una frase que se puede decir tal cual en un anuncio, sin adornos. */
  texto: z.string().min(1).max(500),
  tema: enumAbierto(TEMAS_DE_HECHO),
  fuente: z.object({
    tipo: enumAbierto(TIPOS_DE_FUENTE),
    titulo: z.string().min(1).max(120),
    url: https.optional(),
  }),
  /** Cuándo una persona o una prueba del producto lo comprobó por última vez. */
  verificadoEn: fecha,
  /** Ids de capturas que lo muestran. */
  capturas: z.array(id).max(10).default([]),
});
export type Hecho = z.infer<typeof hecho>;

export const captura = z.object({
  id,
  titulo: z.string().min(1).max(120),
  /** Qué se ve, literal («la pantalla de cobro con dos métodos de pago»), no lo que promete. */
  descripcion: z.string().min(1).max(500),
  tipo: z.enum(TIPOS_DE_CAPTURA),
  ancho: z.number().int().min(1).max(8000),
  alto: z.number().int().min(1).max(8000),
  bytes: z.number().int().min(1).max(MAXIMO_BYTES_CAPTURA),
  capturadaEn: fecha,
  /** Siempre true: la captura sale de una cuenta de demostración, sin datos de clientes. */
  datosDeDemo: z.literal(true),
});
export type Captura = z.infer<typeof captura>;

export const ficha = z.object({
  version: z.string(),
  producto: slug,
  nombre: z.string().min(1).max(80),
  /** Qué es, en dos o tres frases, sin superlativos. */
  resumen: z.string().min(1).max(1000),
  url: https.optional(),
  generadaEn: fecha,
  hechos: z.array(hecho).max(MAXIMO_HECHOS),
  capturas: z.array(captura).max(MAXIMO_CAPTURAS),
  /** Cosas que la gente suele creer que hace y no hace. Geeper nunca las afirma. */
  noHace: z.array(z.string().min(1).max(200)).max(50).default([]),
});
export type Ficha = z.infer<typeof ficha>;

export const pregunta = z.strictObject({
  pregunta: z.string().trim().min(3).max(500),
  /** Para qué la necesita Geeper («el gancho de un video sobre cobros»); ayuda a elegir hechos. */
  paraQue: z.string().max(200).optional(),
});
export type Pregunta = z.infer<typeof pregunta>;

export const ESTADOS_RESPUESTA = ["respondida", "no_se", "no_existe"] as const;

export const respuesta = z
  .object({
    estado: enumAbierto(ESTADOS_RESPUESTA),
    /** Sólo con `respondida`: resume los hechos citados, sin agregar nada. */
    respuesta: z.string().min(1).max(1500).optional(),
    hechos: z.array(id).max(20).default([]),
    capturas: z.array(id).max(10).default([]),
    respondidaEn: fecha,
  })
  .superRefine((r, ctx) => {
    if (r.estado === "respondida" && (!r.respuesta || r.hechos.length === 0)) {
      ctx.addIssue({ code: "custom", message: "Una respuesta lleva texto y cita al menos un hecho de la ficha" });
    }
  });
export type Respuesta = z.infer<typeof respuesta>;

/**
 * Lo que Geeper puede afirmar de una respuesta: nada si no es `respondida` (también un estado
 * desconocido, que cae en "otro"), y si lo es, sólo los hechos citados que existen en la ficha.
 */
export function hechosAfirmables(r: Respuesta, f: Ficha): Hecho[] {
  if (r.estado !== "respondida") return [];
  const porId = new Map(f.hechos.map((h) => [h.id, h]));
  return r.hechos.flatMap((h) => (porId.has(h) ? [porId.get(h)!] : []));
}

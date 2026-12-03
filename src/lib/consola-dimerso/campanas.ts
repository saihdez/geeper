// Copia verificada del contrato de la consola Dimerso: ~/dev/dimerso/platform/consola,
// packages/contrato/src/campanas.ts en el commit d07a42f. No la edites aquí: cambia el original y vuelve a
// copiarlo tal cual. tests/consola-dimerso.test.ts comprueba que firma y esquema siguen funcionando.

/**
 * Resumen de campañas de anuncios que Geeper envía a la consola (campaigns/v1).
 *
 * Va al revés que console/v1: Geeper corre en una PC y la consola puede estar en la nube, así que es
 * Geeper quien firma y la consola quien verifica, con la misma firma `console-sig-v1` de firma.ts.
 *
 * - `PUT {RUTA_CAMPANAS}` con el resumen completo: reemplaza el anterior (no hay altas ni bajas
 *   sueltas). Audiencia `consola:<ambiente>`, actor {@link ACTOR_GEEPER}, motivo
 *   {@link MOTIVO_SINCRONIZACION} e Idempotency-Key como en toda escritura.
 * - La consola guarda sólo el último. Si llega uno con `generado` anterior o igual al guardado,
 *   responde 409 `version_conflict` y no cambia nada (dos envíos cruzados no pisan el más nuevo).
 * - Respuesta correcta: 204 sin cuerpo. Cuerpo de más de {@link MAXIMO_BYTES_RESUMEN}: 413.
 * - Sólo viajan nombres, conteos y resultados. Nunca el brief (audiencia, oferta, afirmaciones),
 *   los guiones ni archivos: la consola no los necesita para llevar el control.
 * - Escrituras estrictas: un campo desconocido se rechaza con 400 `invalid_request`.
 * - Montos enteros en unidades menores (centavos), como en console/v1.
 */
import { z } from "zod";

export const VERSION_CAMPANAS = 1;
export const RUTA_CAMPANAS = "/api/campaigns/v1/snapshot";
export const MAXIMO_BYTES_RESUMEN = 512 * 1024;
export const ACTOR_GEEPER = { id: "geeper", correo: "estudio@geeper.invalid" } as const;
export const MOTIVO_SINCRONIZACION = { codigo: "sincronizacion", texto: "Resumen de campañas de Geeper" } as const;

export function audienciaDeConsola(ambiente: string): string {
  return `consola:${ambiente}`;
}

const fecha = z.iso.datetime({ offset: true });
const conteo = z.number().int().min(0).max(1_000_000_000);
const slug = z.string().regex(/^[a-z][a-z0-9-]{0,31}$/);

export const ESTADOS_CAMPANA = ["borrador", "en-revision", "lista", "activa", "archivada"] as const;

/** Las seis etapas que muestra Geeper (`siguiente.ts`), en orden. */
export const ETAPAS_CAMPANA = ["Tu negocio", "Ideas", "Videos", "Revisión", "Prueba", "Lanzar"] as const;

/**
 * - `sin-prueba`: no hay prueba armada (menos de dos variantes elegidas).
 * - `sin-datos`: armada, sin resultados cargados.
 * - `corriendo`: con resultados, alguna variante no llegó a la muestra decidida.
 * - `terminada`: todas llegaron; `veredicto` dice qué salió.
 */
export const ESTADOS_PRUEBA = ["sin-prueba", "sin-datos", "corriendo", "terminada"] as const;

export const varianteResumida = z.strictObject({
  nombre: z.string().min(1).max(80),
  control: z.boolean(),
  unidades: conteo.nullable(),
  conversiones: conteo.nullable(),
});

export const campanaResumida = z.strictObject({
  /** Id de la campaña en Geeper. */
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  nombre: z.string().min(1).max(120),
  estado: z.enum(ESTADOS_CAMPANA),
  /** Slug del producto de Dimerso (productos.json) o null si la campaña no es de ninguno. */
  producto: slug.nullable(),
  marca: z.string().max(120),
  objetivo: z.string().max(40),
  ubicaciones: z.array(z.string().max(40)).max(20),
  /** 1–6, índice en {@link ETAPAS_CAMPANA} + 1. */
  etapa: z.number().int().min(1).max(6),
  /** El título del siguiente paso, tal como lo muestra Geeper. */
  siguientePaso: z.string().max(200),
  ideas: conteo,
  videos: conteo,
  revision: z.strictObject({ fallan: conteo, faltaSaber: conteo, pasan: conteo }),
  prueba: z.strictObject({
    estado: z.enum(ESTADOS_PRUEBA),
    metrica: z.string().max(120),
    variantes: z.array(varianteResumida).max(10),
    /** Frase corta para la persona; vacía si todavía no hay nada que decir. */
    veredicto: z.string().max(300),
    inicio: z.string().max(40),
    fin: z.string().max(40),
  }),
  /** Lo que se gastó en la plataforma, cargado a mano en Geeper. */
  gasto: z.strictObject({ monto: conteo, moneda: z.string().regex(/^[A-Z]{3}$/) }).nullable(),
  actualizado: fecha,
});
export type CampanaResumida = z.infer<typeof campanaResumida>;

export const resumenCampanas = z
  .strictObject({
    version: z.literal(VERSION_CAMPANAS),
    origen: z.literal("geeper"),
    generado: fecha,
    campanas: z.array(campanaResumida).max(500),
  })
  .superRefine((r, ctx) => {
    const ids = r.campanas.map((c) => c.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hay campañas con el mismo id" });
  });
export type ResumenCampanas = z.infer<typeof resumenCampanas>;

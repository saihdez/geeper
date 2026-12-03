// Copia verificada del contrato de la consola Dimerso: ~/dev/dimerso/platform/consola,
// packages/contrato/src/campanas.ts en el commit 567c3c6. No la edites aquí: cambia el original y vuelve a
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
 *   responde 409 `version_conflict` con `versionActual` = el `generado` guardado, y no cambia nada
 *   (dos envíos cruzados no pisan el más nuevo). Reenviar el mismo resumen también da 409: para
 *   Geeper significa «la consola ya lo tiene».
 * - Un `generado` más de {@link MAXIMO_ADELANTO_SEGUNDOS} en el futuro de la consola se rechaza con
 *   400 `invalid_request`: si no, un reloj adelantado bloquearía los resúmenes siguientes.
 * - Respuesta correcta: 204 sin cuerpo. Cuerpo de más de {@link MAXIMO_BYTES_RESUMEN}: 413
 *   `payload_too_large`. Otro método: 405. Sin secreto configurado o con cualquier fallo antes de
 *   una firma válida (también un actor que no es {@link ACTOR_GEEPER}): 401 `invalid_signature`.
 * - Sólo viajan nombres, conteos y resultados. Nunca el brief (audiencia, oferta, afirmaciones),
 *   los guiones ni archivos: la consola no los necesita para llevar el control.
 * - Escrituras estrictas: un campo desconocido se rechaza con 400 `invalid_request`.
 * - Montos enteros en unidades menores (centavos), como en console/v1.
 */
import { z } from "zod";

export const VERSION_CAMPANAS = 1;
export const RUTA_CAMPANAS = "/api/campaigns/v1/snapshot";
/** 500 campañas y 2000 publicaciones con textos al máximo caben con holgura. */
export const MAXIMO_BYTES_RESUMEN = 2 * 1024 * 1024;
export const MAXIMO_ADELANTO_SEGUNDOS = 300;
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

export const REDES = ["youtube", "tiktok", "instagram", "facebook"] as const;

/** Estados de una publicación en Geeper (`Publicacion.estado`). */
export const ESTADOS_PUBLICACION = [
  "pendiente",
  "subiendo",
  "procesando",
  "publicada",
  "borrador",
  "fallida",
  "cancelada",
] as const;

/** Cuántos días hacia atrás manda Geeper publicaciones ya hechas; las futuras van todas. */
export const DIAS_PASADOS_CALENDARIO = 90;
export const MAXIMO_PUBLICACIONES = 2000;

/**
 * - `red`: Geeper las leyó de la red con la cuenta conectada.
 * - `manual`: las anotó la persona en Geeper (la red no deja leerlas o falta el permiso).
 */
export const FUENTES_ESTADISTICAS = ["red", "manual"] as const;

/**
 * Cómo le fue a un video en su red, la última vez que se midió. Cada cifra es null cuando la red
 * no la da (o no con los permisos que hay); 0 es un cero de verdad.
 */
export const estadisticasPublicacion = z.strictObject({
  vistas: conteo.nullable(),
  meGusta: conteo.nullable(),
  comentarios: conteo.nullable(),
  compartidos: conteo.nullable(),
  fuente: z.enum(FUENTES_ESTADISTICAS),
  /** Cuándo se tomaron estas cifras. */
  medidas: fecha,
});
export type EstadisticasPublicacion = z.infer<typeof estadisticasPublicacion>;

/** Con menos vistas que esto, la interacción no dice nada todavía. */
export const VISTAS_MINIMAS_PARA_COMPARAR = 100;

export interface Rendimiento {
  vistas: number | null;
  /** Vistas divididas por los días desde que se publicó (mínimo 1 día). */
  vistasPorDia: number | null;
  /** (me gusta + comentarios + compartidos) / vistas, de 0 a 1; null sin vistas suficientes. */
  interaccion: number | null;
  /** true si tiene menos de {@link VISTAS_MINIMAS_PARA_COMPARAR} vistas o ninguna cifra. */
  pocosDatos: boolean;
}

/**
 * La misma cuenta en Geeper y en la consola para decir qué video sirvió más: se compara dentro de
 * una misma red, por vistas por día (por defecto) o por interacción.
 */
export function rendimiento(p: { publicada: string | null; estadisticas: EstadisticasPublicacion | null }, ahora: Date): Rendimiento {
  const e = p.estadisticas;
  const vistas = e?.vistas ?? null;
  const desde = p.publicada ? Date.parse(p.publicada) : Number.NaN;
  const dias = Number.isFinite(desde) ? Math.max(1, (ahora.getTime() - desde) / 86_400_000) : null;
  const vistasPorDia = vistas !== null && dias !== null ? vistas / dias : null;
  const partes = e ? [e.meGusta, e.comentarios, e.compartidos].filter((n): n is number => n !== null) : [];
  const pocosDatos = vistas === null || vistas < VISTAS_MINIMAS_PARA_COMPARAR;
  const interaccion = !pocosDatos && partes.length > 0 ? Math.min(1, partes.reduce((a, b) => a + b, 0) / vistas!) : null;
  return { vistas, vistasPorDia, interaccion, pocosDatos };
}

/**
 * Un video programado o publicado en una red, para el calendario de cada producto. Va en el
 * calendario el día de `publicada` si existe; si no, el de `programada`. Sin ninguna de las dos
 * (pendiente sin hora) va a la lista «Sin fecha», que muestra `creada`.
 */
export const publicacionResumida = z.strictObject({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
  /** Slug del producto de Dimerso o null. */
  producto: slug.nullable(),
  /** Id de la campaña si el video salió de una; null si es un video suelto. */
  campana: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).nullable(),
  titulo: z.string().max(150),
  red: z.enum(REDES),
  /** @handle o alias visible de la cuenta, nunca su id ni sus tokens. */
  cuenta: z.string().max(80),
  estado: z.enum(ESTADOS_PUBLICACION),
  creada: fecha,
  programada: fecha.nullable(),
  publicada: fecha.nullable(),
  /** Enlace público al video, sólo https. */
  url: z.url({ protocol: /^https$/ }).max(500).nullable(),
  /** null si todavía no hay cifras (sin publicar, o nadie las midió ni anotó). */
  estadisticas: estadisticasPublicacion.nullable().default(null),
});
export type PublicacionResumida = z.infer<typeof publicacionResumida>;

export const resumenCampanas = z
  .strictObject({
    version: z.literal(VERSION_CAMPANAS),
    origen: z.literal("geeper"),
    generado: fecha,
    campanas: z.array(campanaResumida).max(500),
    /** Publicaciones de los últimos {@link DIAS_PASADOS_CALENDARIO} días y todas las futuras. */
    publicaciones: z.array(publicacionResumida).max(MAXIMO_PUBLICACIONES).default([]),
  })
  .superRefine((r, ctx) => {
    const ids = r.campanas.map((c) => c.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "Hay campañas con el mismo id" });
    const pubs = r.publicaciones.map((p) => p.id);
    if (new Set(pubs).size !== pubs.length) ctx.addIssue({ code: "custom", message: "Hay publicaciones con el mismo id" });
  });
export type ResumenCampanas = z.infer<typeof resumenCampanas>;

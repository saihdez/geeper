/**
 * Lo que se guarda de «Antes de lanzar» en una campaña (`~/geeper-data/anuncios/<id>/prelanzamiento.json`,
 * fuera de `Campana.datos` por lo mismo que el espía: la página guarda la campaña entera cada vez que la
 * persona escribe y pisaría lo que escribe el servidor). Sólo se guarda lo escrito y lo que contestó la IA;
 * los cálculos se rehacen cada vez.
 */
import { z } from "zod";
import { Numeros } from "./economia";

export const LENTES = ["ofertas", "monopolio", "producto"] as const;
export type Lente = (typeof LENTES)[number];

export const Memo = z.object({
  lente: z.enum(LENTES),
  puntaje: z.number().int().min(1).max(10),
  voto: z.enum(["si", "si-con-condiciones", "no"]),
  fuerte: z.array(z.string().max(400)).max(6).default([]),
  riesgos: z.array(z.string().max(400)).max(5).default([]),
  preguntas: z.array(z.string().max(300)).max(6).default([]),
  condiciones: z.array(z.string().max(300)).max(6).default([]),
});
export type Memo = z.infer<typeof Memo>;

export const Comprador = z.object({
  perfil: z.string().max(240),
  decision: z.enum(["compra", "no-compra"]),
  razon: z.string().max(300),
  /** Los cuatro precios del comprador (para el rango aceptable); pueden venir incompletos. */
  precios: z.object({ muyBarato: z.number().nullable(), ganga: z.number().nullable(), caro: z.number().nullable(), muyCaro: z.number().nullable() }).nullable().default(null),
});
export type Comprador = z.infer<typeof Comprador>;

export const Prelanzamiento = z.object({
  /** Cuánta gente tiene que comprar en el panel para pasar (0 a 1). */
  minCompra: z.number().min(0).max(1).default(0.25),
  numeros: Numeros.nullable().default(null),
  /** Respuestas de precio pegadas (una persona por línea, cuatro precios). */
  respuestasPrecio: z.string().max(50_000).default(""),
  junta: z.object({ fecha: z.string(), modelo: z.string(), memos: z.array(Memo).max(3) }).nullable().default(null),
  panel: z.object({ fecha: z.string(), modelo: z.string(), compradores: z.array(Comprador).max(40) }).nullable().default(null),
});
export type Prelanzamiento = z.infer<typeof Prelanzamiento>;

export const VACIO: Prelanzamiento = Prelanzamiento.parse({});

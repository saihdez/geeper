import { z } from "zod";
import { NombreRepo } from "../nombre-repo";
import { SLUG } from "@/lib/webs/esquema";

export const PedidoRepo = z.object({
  baseId: z.string().regex(SLUG), repo: NombreRepo,
  nombre: z.string().trim().min(1).max(80),
  enfoque: z.string().trim().max(700).default(""),
  correo: z.union([z.literal(""), z.email().max(200)]).default(""),
}).strict();
export type PedidoRepo = z.infer<typeof PedidoRepo>;

const texto = (max: number) => z.string().trim().min(2).max(max).refine(s =>
  !/https?:|www\.|@|[<>{}]|(?:\d[ -]?){8}|\b(?:token|password|secret|api[_ -]?key|localhost|postgresql)\b/i.test(s));
const bloque = z.object({ titulo: texto(68), texto: texto(250) });
export const Contenido = z.object({
  titulo: texto(95), descripcion: texto(280), publico: texto(72),
  funciones: z.array(bloque.extend({ fuente: z.number().int().nonnegative() })).min(3).max(6),
  preguntas: z.array(bloque).min(2).max(4),
});
export type ContenidoRepo = z.infer<typeof Contenido>;

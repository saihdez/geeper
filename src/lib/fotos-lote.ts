/** Varias fotos a la vez: lo que se puede pedir. Sin dependencias de servidor: lo usa también la pantalla. */
import { z } from "zod";

export const FORMAS_LOTE = ["1:1", "4:5", "9:16", "16:9"] as const;
export const FONDOS_LOTE = ["dejar", "blanco", "quitar"] as const;
export const MAX_FOTOS_LOTE = 40;

export const PedidoLote = z.object({
  fotos: z.array(z.string().regex(/^m_[a-f0-9]{32}$/)).min(1, "Elige al menos una foto.").max(MAX_FOTOS_LOTE, `Hasta ${MAX_FOTOS_LOTE} fotos a la vez.`),
  /** Vacío: cada foto conserva su forma. */
  formas: z.array(z.enum(FORMAS_LOTE)).max(FORMAS_LOTE.length).default([]),
  fondo: z.enum(FONDOS_LOTE).default("dejar"),
  color: z.boolean().default(false),
}).refine((p) => p.formas.length > 0 || p.fondo !== "dejar" || p.color, "Elige qué arreglar.");
export type PedidoLote = z.infer<typeof PedidoLote>;

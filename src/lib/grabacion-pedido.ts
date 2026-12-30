/** Lo que se elige en «Tu grabación, editada sola». Lo usan el formulario, la ruta, el worker y el script. */
import { z } from "zod";
import { IDS_RITMO, PARTES } from "./ritmo-grabacion";

/** Minutos que se editan de una vez; lo más largo va a Clips. */
export const MAX_MINUTOS = 20;

export const PedidoGrabacion = z.object({
  formato: z.enum(["9:16", "16:9"]).default("9:16"),
  plantilla: z.string().min(1),
  ritmo: z.enum(IDS_RITMO).default("agil"),
  /** Un video que gusta: se mide su ritmo y manda sobre `ritmo`. */
  ejemplo: z.union([z.literal(""), z.url({ protocol: /^https?$/ })]).default(""),
  /** Se lee al empezar. */
  titulo: z.string().trim().max(80).default(""),
  sin: z.array(z.enum(PARTES)).default([]),
  idioma: z.string().min(2).max(5).default("es"),
});
export type PedidoGrabacion = z.infer<typeof PedidoGrabacion>;

import { z } from "zod";

export const fases = ["pendiente", "cola", "desarrollo", "pruebas", "publicacion", "bloqueada", "cerrada"] as const;
export type Fase = typeof fases[number];
export const pasos = ["preparar", "implementar", "validar", "typecheck", "lint", "test", "build", "integrar", "confirmar"] as const;
export type Paso = typeof pasos[number];

export const esquemaTablero = z.object({
  sincronizado: z.number(),
  tickets: z.array(z.object({
    numero: z.number().int().positive(),
    titulo: z.string().max(256),
    fase: z.enum(fases),
    paso: z.enum(pasos).optional(),
    actualizado: z.number(),
    propuesta: z.object({
      plan: z.string(),
      revision: z.string().regex(/^[a-f0-9]{64}$/),
      origen: z.number().int().positive().optional(),
    }).optional(),
    version: z.string().regex(/^\d+\.\d+\.\d+$/).optional(),
    sha: z.string().regex(/^[a-f0-9]{40}$/).optional(),
  })),
});
export type Tablero = z.infer<typeof esquemaTablero>;
export type Ticket = Tablero["tickets"][number];

/**
 * El guion de «Nuevo video» escrito con el modelo que eligió la persona. En «Automático» no se usa: lo
 * escribe MoneyPrinterTurbo con el suyo o, donde no está, el generador propio (generador-propio.ts) con éste. MPT dice tal cual el guion que recibe (`video_script`).
 */
import { guias } from "@/lib/marketing/guias";
import { z } from "zod";
import { MODELO_GANCHOS } from "./ganchos";
import { lineasNegocio, sinLoQueNoDice, type ContextoNegocio } from "@/lib/memoria";
import { pedirJson, type OpcionesLlm } from "./llm-local";
import type { DatosPlantilla } from "@/lib/plantillas";

const Guion = z.object({ guion: z.string().trim().min(40) });

export function promptGuion(tema: string, mpt: DatosPlantilla["mpt"], negocio?: ContextoNegocio | null): string {
  return [
    "Escribe el guion que dirá en voz alta el narrador de un video corto.",
    guias.video,
    `Tema: ${tema}`,
    `Idioma: ${mpt.video_language || "es"}.`,
    `Párrafos: ${mpt.paragraph_number}.`,
    mpt.video_script_prompt ?? "",
    "Empieza con un gancho que dé ganas de seguir mirando. Sólo lo que se dice: sin títulos, sin acotaciones, sin viñetas y sin hashtags. No inventes datos, cifras ni nombres.",
    ...lineasNegocio(negocio),
    'Responde en JSON: {"guion": "..."}',
  ]
    .filter(Boolean)
    .join("\n");
}

export async function escribirGuion(
  tema: string,
  mpt: DatosPlantilla["mpt"],
  op: Pick<OpcionesLlm, "nube" | "ejecutar" | "candado" | "encender" | "signal" | "avisar"> = {},
  negocio?: ContextoNegocio | null,
): Promise<{ guion: string; modelo: string }> {
  const prompt = promptGuion(tema, mpt, negocio);
  const { resultado: r, aviso } = await sinLoQueNoDice(
    negocio?.nunca ?? [],
    () => pedirJson(MODELO_GANCHOS, prompt, Guion, { tarea: "guion del video", eleccion: "guion", esperarGpu: true, temperatura: 0.8, ...op }),
    (x) => x.datos.guion,
  );
  if (aviso) op.avisar?.(aviso);
  return { guion: r.datos.guion, modelo: r.modelo };
}

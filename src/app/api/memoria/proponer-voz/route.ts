import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { MAX_TEXTOS, proponerVoz } from "@/servicios/voz-marca";

export const dynamic = "force-dynamic";

/** «Proponer con mis textos»: solo devuelve la propuesta; no guarda ni los textos ni las listas. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { textos } = z.object({ textos: z.string().trim().min(80, "Pega un poco más de texto").max(MAX_TEXTOS) }).parse(await req.json());
    return json({ propuesta: await proponerVoz(textos) });
  });
}

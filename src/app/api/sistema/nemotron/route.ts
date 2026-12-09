import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { borrarClaveNvidia, claveNvidia, ErrorNube, guardarClaveNvidia, MODELOS_NEMOTRON, pareceClaveNvidia, preguntarNemotron } from "@/lib/nemotron";

export const dynamic = "force-dynamic";

/** Si Geeper tiene clave de NVIDIA y de dónde salió (nunca la clave). */
export async function GET() {
  return manejar(async () => {
    const k = claveNvidia();
    return json({ configurada: !!k, origen: k?.origen ?? null, modelos: { pensar: MODELOS_NEMOTRON.pensar.nombre, rapido: MODELOS_NEMOTRON.rapido.nombre } });
  });
}

const Pedido = z.object({ clave: z.string().trim().min(1).max(300) });

/** Guarda la clave y la prueba con una pregunta corta a Lightning; si NVIDIA la rechaza, no queda guardada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { clave } = Pedido.parse(await req.json());
    if (!pareceClaveNvidia(clave)) return json({ error: "Esa no parece una clave de NVIDIA completa: empieza con «nvapi-» y es larga. Cópiala entera." }, 400);
    guardarClaveNvidia(clave);
    try {
      await preguntarNemotron("Responde sólo: OK", "rapido");
    } catch (e) {
      if (e instanceof ErrorNube && /clave/.test(e.message)) {
        borrarClaveNvidia();
        return json({ error: "NVIDIA no aceptó esa clave. Revisa que la copiaste completa." }, 400);
      }
      return json({ ok: true, aviso: `Quedó guardada, pero no pude probarla: ${e instanceof Error ? e.message : String(e)}.` });
    }
    return json({ ok: true });
  });
}

export async function DELETE() {
  return manejar(async () => {
    borrarClaveNvidia();
    return json({ ok: true });
  });
}

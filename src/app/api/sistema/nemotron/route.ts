import { z } from "zod";
import { enIdioma, json, jsonError, manejar } from "@/lib/http";
import { borrarClaveNvidia, claveNvidia, ErrorNube, guardarClaveNvidia, MODELOS_NEMOTRON, pareceClaveNvidia, preguntarNemotron } from "@/servicios/nemotron";

export const dynamic = "force-dynamic";

/** Si Geeper tiene clave de NVIDIA y de dónde salió (nunca la clave). */
export async function GET() {
  return manejar(async () => {
    const k = claveNvidia();
    return json({ configurada: !!k, origen: k?.origen ?? null, modelos: { pensar: MODELOS_NEMOTRON.pensar.nombre, rapido: MODELOS_NEMOTRON.rapido.nombre } });
  });
}

const Pedido = z.union([z.object({ clave: z.string().trim().min(1).max(300) }), z.object({ probar: z.literal(true) })]);

/** Prueba la clave que Geeper usa ahora con una pregunta corta a Lightning. */
async function probarClave(): Promise<Response> {
  if (!claveNvidia()) return await jsonError("Todavía no hay una clave guardada.", 400);
  try {
    await preguntarNemotron("Responde sólo: OK", "rapido");
    return json({ ok: true });
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    if (e instanceof ErrorNube && /clave/.test(motivo)) return await jsonError("NVIDIA no aceptó la clave: puede que la hayas borrado o que haya vencido. Pega una nueva.", 400);
    return await jsonError(`No pude probarla: ${motivo}.`, 502);
  }
}

/** Guarda la clave y la prueba con una pregunta corta a Lightning; si NVIDIA la rechaza, no queda guardada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = Pedido.parse(await req.json());
    if ("probar" in pedido) return probarClave();
    const { clave } = pedido;
    if (!pareceClaveNvidia(clave)) return await jsonError("Esa no parece una clave de NVIDIA completa: empieza con «nvapi-» y es larga. Cópiala entera.", 400);
    const anterior = claveNvidia();
    guardarClaveNvidia(clave);
    try {
      await preguntarNemotron("Responde sólo: OK", "rapido");
    } catch (e) {
      if (e instanceof ErrorNube && /clave/.test(e.message)) {
        if (anterior?.origen === "geeper") guardarClaveNvidia(anterior.clave);
        else borrarClaveNvidia();
        return await jsonError("NVIDIA no aceptó esa clave. Revisa que la copiaste completa.", 400);
      }
      return json({ ok: true, aviso: await enIdioma(`Quedó guardada, pero no pude probarla: ${e instanceof Error ? e.message : String(e)}.`) });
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

import fs from "node:fs/promises";
import path from "node:path";
import { efectoAnimado } from "@/lib/efectos-animados";
import { RAIZ_REPO } from "@/lib/rutas";

/** Sirve la hoja de un efecto animado para verlo antes de elegirlo. Sólo ids del catálogo. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const e = efectoAnimado(id);
  if (!e) return new Response("No existe", { status: 404 });
  try {
    const datos = await fs.readFile(path.join(RAIZ_REPO, "efectos-animados", `${e.id}.webp`));
    return new Response(new Uint8Array(datos), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=86400" } });
  } catch {
    return new Response("No existe", { status: 404 });
  }
}

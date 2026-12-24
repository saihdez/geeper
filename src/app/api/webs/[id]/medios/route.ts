import { json, manejar } from "@/lib/http";
import { prefijoMedios } from "@/lib/webs/diseno";
import { listarMedios, subirMedio } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const MAX_POR_VEZ = 12;

/** Las imágenes de la web, en el formato del administrador de imágenes del editor. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    return json({ data: (await listarMedios(id)).map((n) => ({ src: `${prefijoMedios(id)}${n}`, name: n })) });
  });
}

/** Sube imágenes desde el editor (campo `archivos`). */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const archivos = (await req.formData()).getAll("archivos").filter((a): a is File => a instanceof File).slice(0, MAX_POR_VEZ);
    if (!archivos.length) throw new Error("Elige una imagen para subir.");
    const data = [];
    for (const a of archivos) {
      const n = await subirMedio(id, a.name, new Uint8Array(await a.arrayBuffer()));
      data.push({ src: `${prefijoMedios(id)}${n}`, name: n });
    }
    return json({ data });
  });
}

import { negocioDeMedios } from "@/servicios/biblioteca";
import { listarMedios } from "@/servicios/artcraft-motor/medios";
import { listarModelos3d, MAX_GLB, subirModelo3d } from "@/servicios/modelos3d";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Los modelos 3D de la biblioteca, del más nuevo al más viejo. */
export async function GET() {
  return manejar(async () => {
    const modelos = await listarModelos3d();
    const suyos = await negocioDeMedios(await listarMedios());
    return json({ modelos: modelos.map((m) => ({ ...m, negocioId: suyos.get(m.token) ?? null })) });
  });
}

/** Sube un modelo 3D: el GLB es el cuerpo entero del pedido y su nombre va en `?nombre=`. */
export async function POST(req: Request) {
  return manejar(async () => {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_GLB) throw new Error("El modelo es muy grande: hasta 200 MB.");
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length > MAX_GLB) throw new Error("El modelo es muy grande: hasta 200 MB.");
    return json({ modelo: await subirModelo3d(bytes, new URL(req.url).searchParams.get("nombre") ?? "") }, 201);
  });
}

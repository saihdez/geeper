import { json, manejar } from "@/lib/http";
import { pedirMejora } from "@/servicios/audio-estudio";

export const dynamic = "force-dynamic";

const MAX_BYTES = 512 * 1024 * 1024;

/** Limpia y nivela una grabación (campo «archivo», audio o video; «tipo»: voz o volumen). Con el procesador. */
export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.formData();
    const archivo = datos.get("archivo");
    if (!(archivo instanceof File) || !archivo.size) throw new Error("Elige una grabación.");
    if (archivo.size > MAX_BYTES) throw new Error("El archivo es muy grande: hasta 512 MB.");
    const trabajo = await pedirMejora(Buffer.from(await archivo.arrayBuffer()), archivo.name, datos.get("tipo") === "volumen" ? "volumen" : "voz");
    return json({ trabajo }, 202);
  });
}

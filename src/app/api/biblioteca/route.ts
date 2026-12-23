import { guardarMedio, listarMedios, tipoDeBytes, TIPOS_DE_MEDIO } from "@/servicios/artcraft-motor/medios";
import { comoImagen } from "@/servicios/estudio-imagenes";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

const MAX_BYTES = 40 * 1024 * 1024;
const MAX_LISTA = 300;

/** Las imágenes de la biblioteca (las de las herramientas y las de ArtCraft), de la más nueva a la más vieja. */
export async function GET() {
  return manejar(async () => {
    const medios = await listarMedios();
    const imagenes = medios
      .filter((m) => m.clase === "image" && !m.interno && !m.quitado)
      .sort((a, b) => b.creado.localeCompare(a.creado))
      .slice(0, MAX_LISTA)
      .map(comoImagen);
    return json({ imagenes });
  });
}

/** Sube una imagen (campo «archivo»; «nombre» opcional). Sólo imágenes: lo demás se rechaza. */
export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.formData();
    const archivo = datos.get("archivo");
    if (!(archivo instanceof File)) throw new Error("No llegó ninguna imagen.");
    if (archivo.size > MAX_BYTES) throw new Error("La imagen es muy grande: hasta 40 MB.");
    const bytes = Buffer.from(await archivo.arrayBuffer());
    const nombreDado = datos.get("nombre");
    const nombre = (typeof nombreDado === "string" && nombreDado.trim() ? nombreDado : archivo.name).trim().slice(0, 80) || "Imagen";
    const tipo = tipoDeBytes(bytes.subarray(0, 16));
    if (!tipo || TIPOS_DE_MEDIO[tipo]?.clase !== "image") throw new Error("Eso no es una imagen: sube una foto PNG, JPG o WebP.");
    const m = await guardarMedio({ bytes }, { origen: "subido", nombre });
    return json({ imagen: comoImagen(m) }, 201);
  });
}

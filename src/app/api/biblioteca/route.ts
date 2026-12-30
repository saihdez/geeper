import { guardarMedio, leerMedio, listarMedios, tipoDeBytes, TIPOS_DE_MEDIO } from "@/servicios/artcraft-motor/medios";
import { anotarNegocio } from "@/lib/pertenencia";
import { negocioDeMedios } from "@/servicios/biblioteca";
import { comoImagen } from "@/servicios/estudio-imagenes";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

const MAX_BYTES = 40 * 1024 * 1024;
const MAX_EDITADO = 512 * 1024 * 1024;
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

/**
 * Sube una imagen (campo «archivo»; «nombre» opcional). Sólo imágenes, salvo con «de» (el token de lo que se abrió
 * en un editor): entonces es su copia editada, que puede ser también un audio o un video, y queda en la misma marca.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.formData();
    const archivo = datos.get("archivo");
    if (!(archivo instanceof File)) throw new Error("No llegó ninguna imagen.");
    const de = datos.get("de");
    const original = typeof de === "string" ? await leerMedio(de) : null;
    if (de !== null && !original) throw new Error("Eso ya no está en la biblioteca.");
    if (archivo.size > (original ? MAX_EDITADO : MAX_BYTES)) throw new Error(original ? "El archivo es muy grande: hasta 512 MB." : "La imagen es muy grande: hasta 40 MB.");
    const bytes = Buffer.from(await archivo.arrayBuffer());
    const nombreDado = datos.get("nombre");
    const nombre = (typeof nombreDado === "string" && nombreDado.trim() ? nombreDado : archivo.name).trim().slice(0, 80) || "Imagen";
    const tipo = tipoDeBytes(bytes.subarray(0, 16));
    if (original) {
      const m = await guardarMedio({ bytes }, { origen: "subido", nombre });
      const negocio = (await negocioDeMedios([original])).get(original.token);
      if (negocio) anotarNegocio(`medio:${m.token}`, negocio);
      return json({ token: m.token }, 201);
    }
    if (!tipo || TIPOS_DE_MEDIO[tipo]?.clase !== "image") throw new Error("Eso no es una imagen: sube una foto PNG, JPG o WebP.");
    // Lo pintado sobre una foto es un archivo de paso: no se ve en la biblioteca.
    const m = await guardarMedio({ bytes }, { origen: "subido", nombre, interno: datos.get("interno") === "1" });
    return json({ imagen: comoImagen(m) }, 201);
  });
}

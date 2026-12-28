import path from "node:path";
import { z } from "zod";
import { encolar } from "@/lib/cola";
import { json, manejar } from "@/lib/http";
import { guardarSubido } from "@/lib/subidos";

export const dynamic = "force-dynamic";

/** Sube un video propio (el cuerpo es el archivo tal cual) y encola la búsqueda de momentos. Nombre e idioma van en la URL. */
export async function POST(req: Request) {
  return manejar(async () => {
    const u = new URL(req.url);
    const opciones = z.object({
      idioma: z.string().min(2).max(5).default("es"),
      min: z.coerce.number().min(3).max(120).default(15),
      max: z.coerce.number().min(3).max(180).default(40),
    }).parse(Object.fromEntries(u.searchParams));
    const final = await guardarSubido(req, u.searchParams.get("nombre") ?? "", { maxGb: 20, muyGrande: "El video pasa de 20 GB: córtalo antes o usa un enlace." });
    const t = await encolar(null, "clip.momentos", { src: final, top: 8, ...opciones });
    return json({ trabajo: t.id, archivo: path.basename(final) }, 201);
  });
}

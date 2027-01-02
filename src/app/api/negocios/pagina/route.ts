import { z } from "zod";
import { guardarAspecto } from "@/lib/identidad-web";
import { json, manejar } from "@/lib/http";
import { leerMarcaWeb } from "@/lib/marca-web";
import { memoriaDe } from "@/lib/memoria-disco";
import { leerNegocios } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** Abre la página de la marca y guarda cómo se ve. No cambia su logo, sus colores ni su letra. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { negocio: id } = z.object({ negocio: z.string().min(1).max(60) }).parse(await req.json());
    const negocio = leerNegocios().negocios.find((n) => n.id === id);
    if (!negocio) throw new Error("Esa marca ya no existe. Recarga la página.");
    const url = memoriaDe(id).pagina?.url;
    if (!url) throw new Error("Primero guarda la dirección de la página.");
    await guardarAspecto(negocio, (await leerMarcaWeb(url, { signal: req.signal, aspecto: true })).lectura);
    return json({ pagina: memoriaDe(id).pagina });
  });
}

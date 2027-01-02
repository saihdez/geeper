import { z } from "zod";
import { manejar } from "@/lib/http";
import { hojaDeMarca } from "@/servicios/hoja-marca";

export const dynamic = "force-dynamic";
const Pedido = z.object({ id: z.string().min(1).max(100), formato: z.enum(["pdf", "png"]).default("pdf"), idioma: z.enum(["es", "en"]).catch("es") });

/** Descarga la hoja de una marca: `?id=…&formato=pdf|png`. */
export async function GET(req: Request) {
  return manejar(async () => {
    const p = Pedido.parse(Object.fromEntries(new URL(req.url).searchParams));
    const { nombre, datos } = await hojaDeMarca(p.id, p.formato, p.idioma);
    return new Response(new Uint8Array(datos), { headers: {
      "content-type": p.formato === "pdf" ? "application/pdf" : "image/png", "cache-control": "no-store",
      "content-disposition": `attachment; filename="marca.${p.formato}"; filename*=UTF-8''${encodeURIComponent(`${nombre.replace(/[\\/:*?"<>|]/g, " ").trim()} - marca.${p.formato}`)}`,
    } });
  });
}

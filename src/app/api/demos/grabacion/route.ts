import { z } from "zod";
import { MAX_CARACTERES_DEMO } from "@/lib/demo-web";
import { json, manejar } from "@/lib/http";
import { guardarSubido } from "@/lib/subidos";
import { crearDemo } from "@/servicios/servicios";

export const dynamic = "force-dynamic";

const Pedido = z.object({
  nombre: z.string().min(1),
  url: z.string().trim().max(2000).default(""),
  formato: z.enum(["9:16", "16:9"]),
  estilo: z.enum(["3d", "plano"]),
  texto: z.string().trim().min(3, "Escribe qué quieres que diga el video").max(MAX_CARACTERES_DEMO, `El texto es muy largo (hasta ${MAX_CARACTERES_DEMO} caracteres, unos 45 s)`),
  plantilla: z.string().min(1),
  propio: z.enum(["0", "1"]).default("0"),
});

/**
 * «Desde una página web» con una grabación de pantalla propia: el cuerpo es el video tal cual (en flujo,
 * no se carga en memoria) y lo demás va en la URL. Queda en ~/geeper-data/_subidos/ y se encola la
 * demo, que usa esa grabación en vez de grabar la página.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const u = new URL(req.url);
    const d = Pedido.parse(Object.fromEntries(u.searchParams));
    const final = await guardarSubido(req, d.nombre, { maxGb: 4, muyGrande: "La grabación pasa de 4 GB: graba sólo la parte que quieres mostrar." });
    const url = d.url && !/^https?:\/\//i.test(d.url) ? `https://${d.url}` : d.url;
    const proyecto = await crearDemo({ url, formato: d.formato, estilo: d.estilo, texto: d.texto, plantilla: d.plantilla, propio: d.propio === "1", grabacion: final });
    return json({ proyecto }, 201);
  });
}

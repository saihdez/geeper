import { z } from "zod";
import { repartirIdentidades, sincronizarEstiloNegocio, slugEnUso } from "@/lib/estilo-negocio";
import { fuentesInstaladas } from "@/lib/catalogo-fuentes";
import { FAMILIAS_LOCALES } from "@/lib/fuentes-letra";
import { json, manejar } from "@/lib/http";
import { AccionMemoria, memoriaVacia } from "@/lib/memoria";
import { accionMemoria, leerMemoria, memoriaActiva } from "@/lib/memoria-disco";
import { leerNegocios } from "@/lib/perfil-disco";

export const dynamic = "force-dynamic";

/** Las que trae Geeper y las instaladas desde Media → Fuentes. */
const familias = () => [...new Set([...FAMILIAS_LOCALES, ...fuentesInstaladas().map((f) => f.familia)])];

/** Los datos del negocio en uso. */
export async function GET() {
  return manejar(async () => {
    const a = memoriaActiva();
    return json({
      negocio: a ? { id: a.negocio.id, nombre: a.negocio.nombre } : null, memoria: a?.memoria ?? memoriaVacia(), roto: a?.roto ?? false,
      familias: familias(), estilo: await slugEnUso().catch(() => undefined),
    });
  });
}

const Pedido = z.object({ negocio: z.string(), cambio: AccionMemoria });

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    if (d.cambio.accion === "imagen") {
      const { titulos, texto } = d.cambio.imagen;
      if ([titulos, texto].some((f) => f && !familias().includes(f))) throw new Error("Esa letra no está en Geeper.");
    }
    const imagenAntes = d.cambio.accion === "imagen" ? (leerMemoria(d.negocio).memoria.imagen ?? {}) : undefined;
    const memoria = await accionMemoria(d.negocio, d.cambio);
    // La letra vive aquí: al cambiarla, el estilo de ese negocio se actualiza.
    const negocio = imagenAntes && leerNegocios().negocios.find((n) => n.id === d.negocio);
    if (negocio) await sincronizarEstiloNegocio(negocio, { imagenAntes }).catch((e: unknown) => console.error(e));
    if (negocio) await repartirIdentidades().catch((e: unknown) => console.error(e));
    return json({ memoria });
  });
}

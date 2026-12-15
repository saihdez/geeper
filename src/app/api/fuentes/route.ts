import { z } from "zod";
import { catalogoFuentes, favoritasFuentes, fuentesInstaladas, instalarFuente, marcarFavorita, quitarFuente } from "@/lib/catalogo-fuentes";
import { FAMILIAS_LOCALES } from "@/lib/fuentes-letra";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** El catálogo de letras (compacto), las instaladas, las que trae Geeper y las favoritas. `?revisar=1` lo vuelve a pedir a Google. */
export async function GET(req: Request) {
  return manejar(async () => {
    const forzar = new URL(req.url).searchParams.get("revisar") === "1";
    const [cat, favoritas] = await Promise.all([catalogoFuentes({ forzar }), favoritasFuentes()]);
    return json({
      // [familia, categoría, estilos, variable (1/0), puesto en lo más usado, puesto en alza, fecha]
      catalogo: (cat?.lista ?? []).map((f) => [f.familia, f.categoria, f.variantes.length, f.variable ? 1 : 0, f.popular, f.tendencia, f.agregada]),
      comprobado: cat?.comprobado ?? null,
      instaladas: fuentesInstaladas().map((f) => ({ familia: f.familia, estilos: f.caras.length })),
      enGeeper: FAMILIAS_LOCALES,
      favoritas,
    });
  });
}

const Pedido = z.object({ accion: z.enum(["instalar", "quitar", "favorita", "no-favorita"]), familia: z.string().trim().min(1).max(100) });

export async function POST(req: Request) {
  return manejar(async () => {
    const { accion, familia } = Pedido.parse(await req.json());
    if (accion === "instalar") await instalarFuente(familia);
    else if (accion === "quitar") {
      if (FAMILIAS_LOCALES.some((f) => f.toLowerCase() === familia.toLowerCase())) throw new Error("Esa letra viene con Geeper y no se puede quitar.");
      await quitarFuente(familia);
    } else await marcarFavorita(familia, accion === "favorita");
    return json({ ok: true });
  });
}

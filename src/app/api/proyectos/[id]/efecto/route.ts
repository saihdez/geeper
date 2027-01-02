import { z } from "zod";
import { guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { agregarEfectoLibre, sonidoLibre } from "@/lib/audio-libre";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { PRESETS, agregarEfecto, efectosInstalados, idEfecto, listarEfectos } from "@/servicios/efectos-sonido";
import { enIdioma, json, manejar, nombreEnIdioma } from "@/lib/http";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";

const Pedido = z.object({
  inicio: z.number().min(0),
  /** Un sonido libre: cuánto suena. Los de fondo se repiten hasta llegar ahí. */
  durante: z.number().min(0.5).max(3600).optional(),
  /** Uno de cuatro: uno libre (viene con Geeper), uno de la biblioteca, uno de los listos o una descripción propia. */
  libre: z.string().regex(/^[a-z0-9-]+$/).optional(),
  biblioteca: z.string().regex(/^sfx-[0-9a-f]{12}$/).optional(),
  preset: z.string().optional(),
  descripcion: z.string().trim().min(3).max(300).optional(),
  segundos: z.number().min(1).max(30).optional(),
});

/**
 * Agrega un efecto de sonido al video en el segundo `inicio`. Si es libre o ya está en la biblioteca, al instante;
 * si hay que crearlo, encola el trabajo (usa la tarjeta gráfica) y responde 202.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const d = Pedido.parse(await req.json());
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
    if (d.libre) {
      const s = sonidoLibre(d.libre);
      if (!s || s.tipo !== "efecto") throw new Error("Ese sonido no está entre los que vienen con Geeper.");
      const { p } = await versionDeProyecto(id);
      const nuevo = await agregarEfectoLibre(dirProyecto(fila.slug), p, s, d.inicio, d.durante);
      const version = await guardarProyecto(id, nuevo, `Efecto de sonido «${s.nombre}» en ${d.inicio.toFixed(1)} s`);
      await registrarAssetsEnDb(id, nuevo);
      return json({ listo: true, version, efecto: await nombreEnIdioma(s) });
    }
    const biblioteca = await listarEfectos();
    const preset = PRESETS.find((p) => p.id === d.preset);
    const segundos = d.segundos ?? preset?.segundos ?? 3;
    const yaHecho = d.biblioteca
      ? biblioteca.find((e) => e.id === d.biblioteca)
      : preset
        ? biblioteca.find((e) => e.id === idEfecto(preset.prompt, segundos))
        : undefined;
    if (d.biblioteca && !yaHecho) throw new Error("Ese sonido ya no está en la biblioteca.");
    if (yaHecho) {
      const { p } = await versionDeProyecto(id);
      const nuevo = await agregarEfecto(dirProyecto(fila.slug), p, yaHecho, d.inicio);
      const version = await guardarProyecto(id, nuevo, `Efecto de sonido «${yaHecho.nombre}» en ${d.inicio.toFixed(1)} s`);
      await registrarAssetsEnDb(id, nuevo);
      return json({ listo: true, version, efecto: await enIdioma(yaHecho.nombre) });
    }
    if (!preset && !d.descripcion) throw new Error("Elige un sonido o descríbelo.");
    if (!efectosInstalados()) throw new Error("Los efectos de sonido no están instalados en esta computadora.");
    const t = await encolar(id, "efecto.generar", {
      nombre: preset?.nombre ?? d.descripcion!.slice(0, 80),
      prompt: preset?.prompt ?? "",
      descripcion: d.descripcion ?? "",
      segundos,
      inicio: d.inicio,
    });
    return json({ listo: false, trabajo: t.id }, 202);
  });
}

import { z } from "zod";
import { encolar } from "@/lib/cola";
import { json, manejar } from "@/lib/http";
import { programa, proponerOrden, rutaComando } from "@/lib/programas";
import { ArgsOrden, instalablePorGeeper, NombrePrograma, usaTarjeta } from "@/lib/programas-texto";

export const dynamic = "force-dynamic";

const Pedido = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("instalar") }),
  /** La IA local arma la orden; nada corre todavía. */
  z.object({ accion: z.literal("proponer"), pedido: z.string().trim().min(3).max(800) }),
  /** La persona confirmó la orden: va a la cola. */
  z.object({ accion: z.literal("correr"), args: ArgsOrden.min(1) }),
]);

export async function POST(req: Request, ctx: { params: Promise<{ nombre: string }> }) {
  return manejar(async () => {
    const nombre = NombrePrograma.parse((await ctx.params).nombre);
    const d = Pedido.parse(await req.json());
    const p = await programa(nombre);
    if (d.accion === "instalar") {
      if (!instalablePorGeeper(p)) return json({ error: "Este programa no se instala desde Geeper. Pídeselo a Claude." }, 400);
      const t = await encolar(null, "programa.instalar", { programa: nombre });
      return json({ trabajo: t.id }, 202);
    }
    if (!rutaComando(p.entry_point ?? "")) return json({ error: "Primero instala este programa." }, 400);
    if (d.accion === "proponer") return json(await proponerOrden(nombre, d.pedido));
    const t = await encolar(null, usaTarjeta(nombre, p.category) ? "programa.tarjeta" : "programa.correr", { programa: nombre, args: d.args });
    return json({ trabajo: t.id }, 202);
  });
}

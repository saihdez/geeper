import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { abrirJuego, estadoKit, ideasDeJuego, juegosPc, ponerEnJuego, quitarDeJuego } from "@/servicios/juegos-pc";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const Pedido = z.object({ id: z.string().regex(/^[0-9a-f]{12}$/), accion: z.enum(["poner", "quitar", "abrir", "ideas"]) });

/** «Los juegos de tu computadora»: cuáles hay y a cuáles se les puede poner el complemento. `?fresco=1` vuelve a buscar. */
export async function GET(req: Request) {
  return manejar(async () => {
    const fresco = new URL(req.url).searchParams.has("fresco");
    const [juegos, piezas] = await Promise.all([juegosPc(fresco), estadoKit()]);
    return json({ juegos, tieneNvidia: piezas.nvidia });
  });
}

/**
 * Sobre un juego instalado: abrirlo, pedir ideas para un juego propio de su tipo (IA local), o ponerle o quitarle el
 * complemento. El juego se elige por su id: aquí no entran rutas.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const { id, accion } = Pedido.parse(await req.json());
    if (accion === "abrir") return json(await abrirJuego(id));
    if (accion === "ideas") return json(await ideasDeJuego(id));
    return json(accion === "poner" ? await ponerEnJuego(id) : await quitarDeJuego(id));
  });
}

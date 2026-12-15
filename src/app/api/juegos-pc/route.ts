import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { estadoKit, juegosPc, ponerEnJuego, quitarDeJuego } from "@/lib/juegos-pc";

export const dynamic = "force-dynamic";

const Pedido = z.object({ id: z.string().regex(/^[0-9a-f]{12}$/), accion: z.enum(["poner", "quitar"]) });

/** «Los juegos de tu computadora»: cuáles hay y a cuáles se les puede poner el complemento. `?fresco=1` vuelve a buscar. */
export async function GET(req: Request) {
  return manejar(async () => {
    const fresco = new URL(req.url).searchParams.has("fresco");
    const [juegos, piezas] = await Promise.all([juegosPc(fresco), estadoKit()]);
    return json({ juegos, tieneNvidia: piezas.nvidia });
  });
}

/** Le pone o le quita el complemento a un juego. El juego se elige por su id: aquí no entran rutas. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { id, accion } = Pedido.parse(await req.json());
    return json(accion === "poner" ? await ponerEnJuego(id) : await quitarDeJuego(id));
  });
}

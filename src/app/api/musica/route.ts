import { json, manejar } from "@/lib/http";
import { Cambio } from "@/lib/musica";
import { exigirEstaPc } from "@/lib/solo-pc";
import { cambiar, datosDeMusica } from "@/servicios/musica";

export const dynamic = "force-dynamic";

/** Todas las canciones, las listas y las favoritas de la app «Música». */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await datosDeMusica());
  });
}

/** Favoritas, listas, lo último que sonó y las carpetas de la persona. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await cambiar(Cambio.parse(await req.json())));
  });
}

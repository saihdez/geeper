import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { abrirSpotify, PAGINA_SPOTIFY, rutaSpotify } from "@/lib/spotify";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json({ instalado: (await rutaSpotify()) !== null, pagina: PAGINA_SPOTIFY });
  });
}

/** Abre el programa oficial de Spotify en esta computadora. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    await abrirSpotify();
    return json({ ok: true });
  });
}

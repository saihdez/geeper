import { listar } from "@/lib/carpetas";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

/** El navegador de carpetas de «Desde una carpeta»: sólo nombres de subcarpetas, nunca archivos. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await listar(new URL(req.url).searchParams.get("ruta") ?? undefined));
  });
}

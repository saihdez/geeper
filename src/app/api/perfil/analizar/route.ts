import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { negocioDesdeLink } from "@/lib/negocio-desde-link";

export const dynamic = "force-dynamic";

/** Lee una página o un repositorio público y propone los datos de «Tu negocio». No guarda el perfil. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { url } = z.object({ url: z.string().trim().min(1).max(2000) }).parse(await req.json());
    return json(await negocioDesdeLink(url, req.signal));
  });
}

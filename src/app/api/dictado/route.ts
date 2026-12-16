import path from "node:path";
import { z } from "zod";
import { dictar, IDIOMAS_DICTADO, MAX_DICTADO_BYTES } from "@/lib/dictado";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/**
 * Dictado por voz de los chats. Multipart: `audio` (la grabación del micrófono), `idioma` y `glosario`
 * (nombres propios que ayudan a escribirlos bien). Devuelve `{ texto }`; no se guarda nada.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const form = await req.formData();
    const audio = form.get("audio");
    if (!(audio instanceof File) || audio.size === 0) throw new Error("No llegó la grabación. Vuelve a intentarlo.");
    if (audio.size > MAX_DICTADO_BYTES) throw new Error("La grabación es muy larga: di tu pedido en menos de 3 minutos.");
    const idioma = z.enum(IDIOMAS_DICTADO).catch("es").parse(form.get("idioma"));
    const glosario = z.string().max(300).optional().catch(undefined).parse(form.get("glosario") ?? undefined);
    const texto = await dictar(new Uint8Array(await audio.arrayBuffer()), {
      extension: path.extname(audio.name).toLowerCase(),
      idioma,
      glosario,
      signal: req.signal,
    });
    return json({ texto });
  });
}

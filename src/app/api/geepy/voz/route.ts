import { z } from "zod";
import { manejar } from "@/lib/http";
import { decirFrase } from "@/lib/voz-hablada";

export const dynamic = "force-dynamic";

const Pedido = z.object({ texto: z.string().trim().min(1).max(600), voz: z.string().regex(/^[a-z]{2}_[a-z]+$/) });

/** Una frase de Geepy en voz alta (Kokoro, en el procesador). Devuelve el WAV; no se guarda nada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { texto, voz } = Pedido.parse(await req.json());
    return new Response(new Uint8Array(await decirFrase(texto, voz)), { headers: { "content-type": "audio/wav", "cache-control": "no-store" } });
  });
}

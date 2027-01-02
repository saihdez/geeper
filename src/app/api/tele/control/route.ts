import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { TECLAS, type Tecla } from "@/lib/tele-flujo";
import { mandarATele } from "@/lib/tele-ver";

export const dynamic = "force-dynamic";

const lado = z.number().int().min(1).max(8192);
const punto = { x: z.number().int().min(0).max(8192), y: z.number().int().min(0).max(8192), ancho: lado, alto: lado };
const Orden = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("tecla"), tecla: z.enum(Object.keys(TECLAS) as [Tecla, ...Tecla[]]), baja: z.boolean(), repite: z.number().int().min(0).max(100_000) }).strict(),
  // scrcpy acepta hasta 300 bytes por vez; la página manda letra por letra.
  z.object({ tipo: z.literal("texto"), texto: z.string().min(1).max(70) }).strict(),
  z.object({ tipo: z.literal("toque"), fase: z.enum(["baja", "sube", "mueve"]), ...punto }).strict(),
  z.object({ tipo: z.literal("rueda"), pasos: z.number().min(-16).max(16), ...punto }).strict(),
]);

/** El control de la tele que se está viendo en el navegador. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json({ ok: mandarATele(Orden.parse(await req.json())) });
  });
}

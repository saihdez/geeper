import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { tableroDeIdea } from "@/servicios/tablero-idea";

export const dynamic = "force-dynamic";

/** Un tablero nuevo con fotos libres de esa idea. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { idea } = z.object({ idea: z.string().trim().min(3, "Escribe tu idea.").max(200) }).parse(await req.json());
    return json({ tablero: await tableroDeIdea(idea, req.signal) }, 201);
  });
}

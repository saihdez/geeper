import { json, manejar } from "@/lib/http";
import { leerCola } from "@/lib/opiniones";
import { leerIdeas } from "@/lib/opiniones-ideas";

export const dynamic = "force-dynamic";

/** «Lo que otros pidieron»: las ideas públicas (una vez al día) y a cuáles ya te sumaste en esta PC. */
export async function GET(req: Request) {
  return manejar(async () => {
    const forzar = new URL(req.url).searchParams.has("forzar");
    const [ideas, cola] = await Promise.all([leerIdeas({ forzar }), leerCola()]);
    return json({ ideas, votos: cola.votos });
  });
}

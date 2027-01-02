import { z } from "zod";
import { agendaDesdeLaBase } from "@/lib/anuncios/agenda";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

const Dia = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** El calendario de Anuncios entre dos días (como mucho 62). Sólo lee; sin IA ni GPU. */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const desde = Dia.parse(q.get("desde"));
    const hasta = Dia.parse(q.get("hasta"));
    const dias = (Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000;
    if (!(dias >= 0 && dias <= 62)) throw new z.ZodError([{ code: "custom", path: ["hasta"], message: "Tramo inválido", input: hasta }]);
    return json(await agendaDesdeLaBase(desde, hasta));
  });
}

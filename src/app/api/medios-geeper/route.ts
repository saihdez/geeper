import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { listarMediosGeeper } from "@/servicios/medios-geeper";

export const dynamic = "force-dynamic";

/** GET /api/medios-geeper?tipo=image|video|audio → lo hecho en Geeper que se puede usar como entrada. */
export async function GET(req: Request) {
  return manejar(async () => {
    const tipo = z.enum(["image", "video", "audio"]).parse(new URL(req.url).searchParams.get("tipo"));
    return json(await listarMediosGeeper(tipo));
  });
}

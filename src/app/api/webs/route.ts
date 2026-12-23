import { json, manejar } from "@/lib/http";
import { crearWeb, listarWebs, NuevaWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ webs: await listarWebs() }));
}

export async function POST(req: Request) {
  return manejar(async () => {
    const web = await crearWeb(NuevaWeb.parse(await req.json()));
    return json({ id: web.id }, 201);
  });
}

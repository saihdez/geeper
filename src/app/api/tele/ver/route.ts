import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { teleAbierta } from "@/lib/tele-emulador";
import { flujoTele } from "@/lib/tele-ver";

export const dynamic = "force-dynamic";

/** La imagen y el sonido de la tele, sin fin, hasta que se cierre la pestaña. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    if (!(await teleAbierta())) return json({ error: "La tele está apagada." }, 409);
    return new Response(flujoTele(), { headers: { "content-type": "application/octet-stream", "cache-control": "no-store, no-transform" } });
  });
}

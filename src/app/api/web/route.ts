/**
 * Geeper en la web (docs/WEB.md): emparejar o desconectar la web de esta PC. Sólo desde la propia PC: el
 * proxy (src/proxy.ts) rechaza los POST de otro sitio, y la puerta de la web (src/lib/puerta-web.ts) nunca
 * deja pasar /api/web.
 */
import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { direccionWeb, estadoClave, nuevaClave, olvidarClave, origenWeb } from "@/lib/puerta-web";

export const dynamic = "force-dynamic";

export async function GET() {
  return manejar(async () => json({ ...estadoClave(), origen: origenWeb() }));
}

export async function POST(req: Request) {
  return manejar(async () => {
    const { accion } = z.object({ accion: z.enum(["vincular", "olvidar"]) }).parse(await req.json());
    if (accion === "olvidar") {
      olvidarClave();
      return json({ ok: true });
    }
    // La clave viaja de vuelta a la web en el fragmento (#), que el navegador no manda a ningún servidor.
    return json({ volver: `${direccionWeb()}#vincular=${nuevaClave()}` });
  });
}

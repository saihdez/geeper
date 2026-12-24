import { json, manejar } from "@/lib/http";
import { estadoExplorador } from "@/lib/instalar-explorador";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

/** Si rustyfiles (con el que Geeper abre las carpetas) está instalado y cómo va su instalación (la empieza /api/mi-carpeta). */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoExplorador());
  });
}

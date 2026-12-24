import { json, manejar } from "@/lib/http";
import { estadoExplorador, instalarExplorador } from "@/lib/instalar-explorador";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

/** Si rustyfiles (con el que Geeper abre las carpetas) está instalado y cómo va su instalación. */
export async function GET(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await estadoExplorador());
  });
}

/** Instala rustyfiles (descarga oficial verificada). Vuelve enseguida; el avance se lee con GET. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    instalarExplorador();
    return json(await estadoExplorador(), 202);
  });
}

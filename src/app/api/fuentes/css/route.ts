import { cssInstaladas, fuentesInstaladas } from "@/lib/catalogo-fuentes";
import { ruta } from "@/lib/web";

export const dynamic = "force-dynamic";

/** Los @font-face de las letras instaladas: la pantalla las dibuja sin pedirlas a Google (el navegador baja sólo las que se usan). */
export function GET() {
  const css = cssInstaladas(fuentesInstaladas(), ruta("/api/fuentes/archivo"));
  return new Response(css, { headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache" } });
}

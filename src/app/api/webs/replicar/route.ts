import { craftInstalado } from "@/lib/craft-replicador";
import { json, manejar } from "@/lib/http";
import { crearWebDesdeOtra, DesdeOtraWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
// Abrir y capturar una web real tarda de 20 s a un par de minutos.
export const maxDuration = 300;

/** ¿Se puede partir de otra web? Hace falta Craft Anything instalado (Apps). */
export async function GET() {
  return manejar(async () => json({ disponible: craftInstalado() }));
}

/** Captura la web con el replicador de Craft Anything y crea una web de Geeper que se le parece. */
export async function POST(req: Request) {
  return manejar(async () => {
    const web = await crearWebDesdeOtra(DesdeOtraWeb.parse(await req.json()));
    return json({ id: web.id }, 201);
  });
}

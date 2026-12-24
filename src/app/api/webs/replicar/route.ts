import { randomUUID } from "node:crypto";
import { craftInstalado } from "@/lib/craft-replicador";
import { json, manejar } from "@/lib/http";
import { crearWebDesdeOtra, DesdeOtraWeb } from "@/servicios/webs/disco";
import type { ProgresoSitio } from "@/servicios/webs/sitio";

export const dynamic = "force-dynamic";
export const maxDuration = 3600;

// En la aplicación local una importación puede durar más que la conexión HTTP del editor.
type Estado = ProgresoSitio & { id?: string; fallo?: string };
const proceso = globalThis as typeof globalThis & { geeperImportaciones?: Map<string,Estado> };
const tareas = proceso.geeperImportaciones ??= new Map<string,Estado>();

export async function GET(req: Request) {
  return manejar(async () => {
    const tarea = new URL(req.url).searchParams.get("tarea");
    if (!tarea) return json({ disponible: craftInstalado() });
    const estado = tareas.get(tarea);
    if (!estado) throw new Error("No se encontró la importación. Revisa Tus webs.");
    return json(estado);
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.json();
    const entrada = DesdeOtraWeb.parse(datos);
    if (!entrada.propia || !datos.enSegundoPlano) {
      const web = await crearWebDesdeOtra(entrada);
      return json({ id: web.id }, 201);
    }
    const tarea = randomUUID();
    const estado: Estado = { leidas: 0, encontradas: 0, omitidas: 0 };
    tareas.set(tarea, estado);
    void crearWebDesdeOtra(entrada, p => Object.assign(estado,p))
      .then(web => { estado.id = web.id; })
      .catch(e => { estado.fallo = e instanceof Error ? e.message : "No se pudo importar el sitio."; })
      .finally(() => { setTimeout(() => tareas.delete(tarea), 3600000).unref(); });
    return json({ tarea }, 202);
  });
}

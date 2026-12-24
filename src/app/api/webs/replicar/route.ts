import { iniciarWeb, ocultarTareaWeb, tareaWeb, tareasWeb } from "@/servicios/webs/tareas";
import { craftInstalado } from "@/lib/craft-replicador";
import { json, manejar } from "@/lib/http";
import { crearWebDesdeOtra, DesdeOtraWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
export const maxDuration = 3600;

export async function GET(req: Request) {
  return manejar(async () => {
    const params = new URL(req.url).searchParams;
    if (params.has("tareas")) return json({ tareas: tareasWeb() });
    const tarea = params.get("tarea");
    if (!tarea) return json({ disponible: craftInstalado() });
    const estado = tareaWeb(tarea);
    if (!estado) throw new Error("No se encontró la importación. Revisa Tus webs.");
    return json(estado);
  });
}

export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.json();
    const entrada = DesdeOtraWeb.parse(datos);
    if (!datos.enSegundoPlano) {
      const web = await crearWebDesdeOtra(entrada);
      return json({ id: web.id }, 201);
    }
    const nombre = entrada.nombre || new URL(entrada.url).hostname;
    return json(iniciarWeb(nombre, "editor", (negocio, avance) => crearWebDesdeOtra(entrada, avance, negocio)), 202);
  });
}

export async function DELETE(req: Request) {
  return manejar(async () => {
    ocultarTareaWeb(new URL(req.url).searchParams.get("tarea") ?? "");
    return json({ ok: true });
  });
}

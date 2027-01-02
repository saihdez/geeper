import { iniciarWeb } from "@/servicios/webs/tareas";
import { leerContenido } from "@/lib/contenido-web";
import { json, manejar } from "@/lib/http";
import { negocioDeMarca } from "@/lib/memoria-disco";
import { conNegocio } from "@/lib/pertenencia";
import { crearDesdeBase, DesdeBase, crearWeb, listarWebs, NuevaWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
// Con una marca que tiene página, se abre y se fotografía: tarda cerca de medio minuto.
export const maxDuration = 300;

export async function GET() {
  return manejar(async () => json({ webs: conNegocio(await listarWebs(), (w) => `webs:${w.id}`, (w) => negocioDeMarca(w.nombre)?.id) }));
}

export async function POST(req: Request) {
  return manejar(async () => {
    const datos = await req.json();
    const fondo = new URL(req.url).searchParams.get("fondo");
    if (datos && typeof datos === "object" && "baseId" in datos) {
      const base = DesdeBase.parse(datos);
      if (fondo) return json(iniciarWeb(base.nombre, fondo === "editor" ? "editor" : "ajustes", negocio => crearDesdeBase(base, negocio)), 202);
      return json({ id: (await crearDesdeBase(base)).id }, 201);
    }
    const nueva = NuevaWeb.parse(datos);
    if (fondo) {
      const destino = fondo === "sites" ? nueva.producto ? "editor" : "plantillas" : "ajustes";
      return json(iniciarWeb(nueva.negocio.nombre, destino, negocio => crearWeb(nueva, leerContenido, negocio)), 202);
    }
    return json({ id: (await crearWeb(nueva, leerContenido)).id }, 201);
  });
}

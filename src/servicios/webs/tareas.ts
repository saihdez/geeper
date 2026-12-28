import { randomUUID } from "node:crypto";
import { respuestaDeError } from "@/lib/http";
import { negocioActivo } from "@/lib/negocios";
import { leerNegocios } from "@/lib/perfil-disco";
import type { ProgresoSitio } from "./sitio";

export type TareaWeb = ProgresoSitio & {
  tarea: string;
  etapa?: "analizar" | "redactar" | "montar";
  resumen?: { repo: string; commit: string; ia: boolean; fuentes: string[] };
  nombre: string;
  destino: "editor" | "plantillas" | "ajustes";
  id?: string;
  fallo?: string;
};

type Crear = (negocio: string | null, avance: (p: ProgresoSitio | Pick<TareaWeb, "etapa" | "resumen">) => void) => Promise<{ id: string; negocio: { nombre: string } }>;

// El servidor local es el dueño del trabajo. La pestaña sólo consulta su estado.
const proceso = globalThis as typeof globalThis & { geeperTareasWeb?: Map<string, TareaWeb> };
const tareas = proceso.geeperTareasWeb ??= new Map<string, TareaWeb>();

export function iniciarWeb(nombre: string, destino: TareaWeb["destino"], crear: Crear) {
  const negocio = negocioActivo(leerNegocios())?.id ?? null;
  const tarea = randomUUID();
  const estado: TareaWeb = { tarea, nombre, destino, leidas: 0, encontradas: 0, omitidas: 0 };
  tareas.set(tarea, estado);
  void Promise.resolve()
    .then(() => crear(negocio, p => Object.assign(estado, p)))
    .then(web => { estado.nombre = web.negocio.nombre; estado.id = web.id; })
    .catch(error => { estado.fallo = respuestaDeError(error).error || "No se pudo crear la web."; })
    .finally(() => { setTimeout(() => tareas.delete(tarea), 3600000).unref(); });
  return { tarea };
}

export const tareasWeb = () => Array.from(tareas.values()).reverse();
export const tareaWeb = (id: string) => tareas.get(id);

export function ocultarTareaWeb(id: string) {
  const t = tareas.get(id);
  if (t && (t.id || t.fallo)) tareas.delete(id);
}

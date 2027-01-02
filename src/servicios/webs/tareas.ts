import fs from "node:fs";
import path from "node:path";
import { dirDatos } from "@/lib/rutas";
import { randomUUID } from "node:crypto";
import { respuestaDeError } from "@/lib/http";
import { negocioActivo } from "@/lib/negocios";
import { leerNegocios } from "@/lib/perfil-disco";
import type { ProgresoSitio } from "./sitio";

export type TareaWeb = ProgresoSitio & {
  tarea: string;
  negocioId: string | null;
  marca?: string;
  actualizado: number;
  interrumpida?: boolean;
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
const HORA = 3600000;
const archivo = () => path.join(dirDatos(), "avisos-web.json");

function recuperar() {
  let cambio = false;
  const avisos = new Map<string, TareaWeb>();
  try {
    const anteriores: TareaWeb[] = JSON.parse(fs.readFileSync(archivo(), "utf8"));
    for (const t of anteriores) {
      if (t.actualizado < Date.now() - HORA && (t.id || t.fallo)) continue;
      if (!t.id && !t.fallo) {
        cambio = true;
        t.actualizado = Date.now();
        t.interrumpida = true;
        t.fallo = "Se interrumpió la creación de la web.";
      }
      avisos.set(t.tarea, t);
    }
  } catch { /* Primer inicio o registro ilegible. Nunca se relanza el trabajo. */ }
  if (cambio) guardar(avisos);
  return avisos;
}

function registro() {
  return proceso.geeperTareasWeb ??= recuperar();
}

// Sólo estado de la operación. Nunca guardamos el pedido ni las fuentes privadas.
function guardar(tareas = registro()) {
  const destino = archivo();
  const temporal = destino + "." + process.pid;
  try {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.writeFileSync(temporal, JSON.stringify([...tareas.values()], (k, v) => k === "resumen" ? undefined : v), { mode: 0o600 });
    fs.renameSync(temporal, destino);
  } catch { /* El resultado sigue disponible en memoria si el disco no permite guardar el aviso. */ }
}

export function iniciarWeb(nombre: string, destino: TareaWeb["destino"], crear: Crear) {
  const elegido = negocioActivo(leerNegocios());
  const negocio = elegido?.id ?? null;
  const tareas = registro();
  const tarea = randomUUID();
  const estado: TareaWeb = { tarea, nombre, destino, negocioId: negocio, marca: elegido?.nombre, actualizado: Date.now(), leidas: 0, encontradas: 0, omitidas: 0 };
  tareas.set(tarea, estado);
  guardar();
  void Promise.resolve()
    .then(() => crear(negocio, p => {
      const anterior = estado.etapa;
      Object.assign(estado, p);
      if (estado.etapa !== anterior || Date.now() - estado.actualizado > 3000) {
        estado.actualizado = Date.now();
        guardar();
      }
    }))
    .then(web => { estado.nombre = web.negocio.nombre; estado.id = web.id; })
    .catch(error => { estado.fallo = respuestaDeError(error).error || "No se pudo crear la web."; })
    .finally(() => { estado.actualizado = Date.now(); guardar(); });
  return { tarea };
}

export function tareasWeb() {
  const tareas = registro();
  for (const t of tareas.values()) if ((t.id || t.fallo) && t.actualizado < Date.now() - HORA) tareas.delete(t.tarea);
  return Array.from(tareas.values()).reverse();
}
export const tareaWeb = (id: string) => registro().get(id);

export function ocultarTareaWeb(id: string) {
  const t = registro().get(id);
  if (t && (t.id || t.fallo)) {
    registro().delete(id);
    guardar();
  }
}

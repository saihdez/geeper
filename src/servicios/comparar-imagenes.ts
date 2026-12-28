/** «Comparar dos modelos» en «Crear una imagen»: el mismo pedido y la misma semilla, con dos modelos que ya están en esta PC. */
import type { Formato } from "@/lib/esquema";
import { ajustesImagen, modeloImagen, MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { estadoModelos, instalacionWan2gp, type AjustesWan2gp } from "@/lib/wan2gp";
import { ajustesDelPlan, disponibles, type Plan } from "./artcraft-motor/catalogo";

/** Z-Image, la que dibuja cuando no se elige nada: no está en la lista de modelos para elegir. */
export const DE_SIEMPRE = "siempre";
export const nombreModelo = (id: string) => (id === DE_SIEMPRE ? "Z-Image" : modeloImagen(id).nombre);

let previo: { cuando: number; valor: { id: string; nombre: string }[] } | null = null;
/** Sólo los bajados: comparar no descarga nada. Se recuerda un minuto, porque la pantalla pregunta seguido. */
export function modelosParaComparar(ahora = Date.now()): { id: string; nombre: string }[] {
  if (previo && ahora - previo.cuando < 60_000) return previo.valor;
  const d = disponibles();
  const estado = estadoModelos(instalacionWan2gp(), MODELOS_IMAGEN);
  const ids = [...(d.imagen ? [DE_SIEMPRE] : []), ...MODELOS_IMAGEN.filter((m) => !m.nube && estado[m.id] === "listo").map((m) => m.id)];
  previo = { cuando: ahora, valor: ids.map((id) => ({ id, nombre: nombreModelo(id) })) };
  return previo.valor;
}

/** Los ajustes de cada modelo para el mismo pedido, sin el acabado de video que `ajustesImagen` agrega. */
export function ajustesComparar(plan: Extract<Plan, { clase: "image" }>, semilla: number): { nombre: string; ajustes: AjustesWan2gp }[] {
  const [w, h] = plan.resolucion.split("x").map(Number) as [number, number];
  const formato: Formato = w > h ? "16:9" : w < h ? "9:16" : "1:1";
  return plan.comparar!.map((id) => ({
    nombre: nombreModelo(id),
    ajustes: id === DE_SIEMPRE ? ajustesDelPlan({ ...plan, cantidad: 1 }, { referencias: [] }, semilla) : { ...ajustesImagen(id, plan.prompt, formato, semilla), prompt: plan.prompt },
  }));
}

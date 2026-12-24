"use client";
/** Crear una web desde ShadyAI: la misma ruta que usa «Webs» (`POST /api/webs`), sin llamar a ninguna IA. */
import { postJson } from "./comun";
import { pedidoDe, rutaEditor } from "@/servicios/shady/sites";

/** Crea la web y devuelve su id y el enlace del editor, donde se le pide a la IA lo demás. */
export async function crearSite(descripcion: string, idioma = "es"): Promise<{ id: string; enlace: string }> {
  const pedido = pedidoDe(descripcion, idioma);
  const { id } = await postJson<{ id: string }>("/api/webs", pedido);
  return { id, enlace: rutaEditor(id, !pedido.producto) };
}

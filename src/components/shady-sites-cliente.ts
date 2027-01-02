"use client";
/** Crear una web desde ShadyAI: la misma ruta que usa «Webs» (`POST /api/webs`), sin llamar a ninguna IA. */
import { pedir, postJson } from "./comun";
import { pedidoDe, rutaEditor, type ProductoSites } from "@/servicios/shady/sites";

/** Crea la web y devuelve su id y el enlace del editor, donde se le pide a la IA lo demás. */
export async function crearSite(descripcion: string, idioma = "es"): Promise<{ id: string; enlace: string }> {
  // Sin la lista de productos la web sale igual, con lo que se describió.
  const { productos } = await pedir<{ productos: ProductoSites[] }>("/api/productos").catch(() => ({ productos: [] }));
  const pedido = pedidoDe(descripcion, idioma, productos);
  const { id } = await postJson<{ id: string }>("/api/webs", pedido);
  return { id, enlace: rutaEditor(id, !pedido.producto) };
}

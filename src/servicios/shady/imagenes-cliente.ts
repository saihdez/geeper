/** ShadyAI → Imágenes (navegador): pedir una imagen y mirar cómo va. Sin Node. */
export type FormatoImagen = "cuadrada" | "horizontal" | "vertical";

export interface OpcionesImagen {
  formato?: FormatoImagen;
  /** 1, 2 o 4 imágenes por pedido. */
  cantidad?: 1 | 2 | 4;
  elementos?: string[];
  comparar?: [string, string];
}

/** Dirección de una imagen de la biblioteca; `miniatura` para las listas, `descargar` para guardarla. */
export const urlDeImagen = (token: string, modo?: "miniatura" | "descargar") => `/api/biblioteca/${token}${modo ? `?${modo}` : ""}`;

/**
 * Pone un pedido en la cola de Geeper (no genera nada hasta que le toque la tarjeta) y devuelve el id del
 * trabajo, que se muestra con `<ImagenDeTrabajo trabajoId=… />`. Lanza con el mensaje a mostrar si falla.
 */
export async function pedirImagen(pedido: string, opciones: OpcionesImagen = {}, clave: string = crypto.randomUUID()): Promise<string> {
  const r = await fetch("/api/shady/imagenes", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pedido, formato: opciones.formato ?? "cuadrada", cantidad: opciones.cantidad ?? 1, elementos: opciones.elementos ?? [], comparar: opciones.comparar, clave }),
  });
  const d = (await r.json().catch(() => ({}))) as { trabajo?: string; error?: string };
  if (!r.ok || !d.trabajo) throw new Error(d.error || "No se pudo pedir la imagen.");
  return d.trabajo;
}

"use client";
import { nombreDeProducto } from "@/lib/productos";
import { useProductos } from "./use-productos";

/**
 * Las opciones de un <select> de producto: los repos de la persona. Si lo guardado es de un repo que ya no
 * está en la lista, también aparece, para no cambiarlo sin querer.
 */
export function OpcionesProductos({ actual }: { actual?: string | null }) {
  const { productos } = useProductos();
  const lista = productos ?? [];
  const suelto = actual && !lista.some((p) => p.id === actual) ? actual : null;
  return (
    <>
      {lista.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
      {suelto && <option value={suelto}>{nombreDeProducto(suelto)}</option>}
    </>
  );
}

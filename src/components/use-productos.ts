"use client";
import { useEffect, useState } from "react";
import type { InfoProducto } from "@/lib/paquetes/catalogo";
import { pedir } from "./comun";

/** Lo que pide la pantalla una sola vez por carga: la lista cambia sólo al sumar o quitar un repo. */
let pedido: Promise<InfoProducto[]> | null = null;

/**
 * Los productos de la persona: uno por cada repo en uso (la lista de ShadyAI). `productos` es null mientras
 * carga y [] si todavía no tiene repos (la pantalla invita a sumarlos).
 */
export function useProductos() {
  const [productos, setProductos] = useState<InfoProducto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    pedido ??= pedir<{ productos: InfoProducto[] }>("/api/productos").then((d) => d.productos, (e: unknown) => {
      pedido = null;
      throw e;
    });
    pedido.then(
      (l) => vivo && setProductos(l),
      (e: unknown) => vivo && (setProductos([]), setError(e instanceof Error ? e.message : String(e))),
    );
    return () => {
      vivo = false;
    };
  }, []);
  return { productos, error };
}

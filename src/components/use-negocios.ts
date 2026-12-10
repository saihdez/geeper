"use client";
import { useEffect, useState } from "react";
import type { ListaNegocios } from "@/lib/negocios";
import { AL_CAMBIAR_NEGOCIOS, cargarNegocios } from "@/lib/perfil-cliente";

/** La lista de negocios, al día aunque la cambie otra parte de la pantalla. null mientras carga. */
export function useNegocios() {
  const [lista, setLista] = useState<ListaNegocios | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    const leer = () =>
      cargarNegocios().then(
        (l) => vivo && (setLista(l), setError(null)),
        (e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)),
      );
    void leer();
    window.addEventListener(AL_CAMBIAR_NEGOCIOS, leer);
    return () => {
      vivo = false;
      window.removeEventListener(AL_CAMBIAR_NEGOCIOS, leer);
    };
  }, []);
  return { lista, error };
}

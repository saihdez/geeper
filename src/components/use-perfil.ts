"use client";
import { useCallback, useEffect, useState } from "react";
import { cargarPerfil, guardarPerfilCliente } from "@/lib/perfil-cliente";
import type { PerfilNegocio } from "@/lib/perfil";

/**
 * El perfil de «Tu negocio» para el estado inicial de un formulario. `cargando` es true hasta la primera
 * respuesta; con `perfil` en null (todavía no hay), el formulario usa lo de siempre.
 */
export function usePerfil() {
  const [perfil, setPerfil] = useState<PerfilNegocio | null>(null);
  const [cargando, setCargando] = useState(true);
  useEffect(() => {
    let vivo = true;
    cargarPerfil()
      .then((p) => vivo && setPerfil(p))
      .catch(() => undefined)
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, []);
  const guardar = useCallback(async (cambios: Partial<PerfilNegocio>) => {
    const p = await guardarPerfilCliente(cambios);
    setPerfil(p);
    return p;
  }, []);
  return { perfil, cargando, guardar };
}

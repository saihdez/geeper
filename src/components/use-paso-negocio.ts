"use client";
/** El paso de «Mi negocio» que falta, para enlazarlo desde otras pantallas. En la web, ninguno. */
import { avanceNegocio, pasoPendiente } from "@/lib/avance-negocio";
import { useMemoria } from "./use-memoria";
import { usePerfil } from "./use-perfil";

export function usePasoNegocio() {
  const { perfil } = usePerfil();
  const { datos } = useMemoria();
  return perfil && datos?.negocio ? pasoPendiente(perfil.nombre, avanceNegocio(perfil, datos.memoria)) : null;
}

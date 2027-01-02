"use client";
import { useEffect } from "react";
import { ruta } from "@/lib/web";

/** «Tu estilo» vive en «Mi negocio»: los enlaces guardados siguen llegando. */
export default function Pagina() {
  useEffect(() => window.location.replace(`${ruta("/negocios")}${window.location.search}#estilos`), []);
  return null;
}

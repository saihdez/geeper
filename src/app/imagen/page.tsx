import { SeccionWorkflows } from "@/components/workflows";
import { Suspense } from "react";
import { VistaImagenes } from "@/components/shady-imagenes";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("crearImagen");

export default function Imagen() {
  return <Suspense><SeccionWorkflows seccion="imagen"><VistaImagenes pagina /></SeccionWorkflows></Suspense>;
}

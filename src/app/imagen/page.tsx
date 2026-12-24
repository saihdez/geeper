import { Suspense } from "react";
import { VistaImagenes } from "@/components/shady-imagenes";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("crearImagen");

export default function Imagen() {
  return <Suspense><VistaImagenes pagina /></Suspense>;
}

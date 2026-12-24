import { VistaImagenes } from "@/components/shady-imagenes";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("crearImagen");

export default function Imagen() {
  return <VistaImagenes pagina />;
}

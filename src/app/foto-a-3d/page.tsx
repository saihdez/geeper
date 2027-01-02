import { FotoA3d } from "@/components/foto-a-3d";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("fotoA3d");

export default function Pagina() {
  return <FotoA3d pagina="objeto" />;
}

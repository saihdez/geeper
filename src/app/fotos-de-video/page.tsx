import { FotosDeVideo } from "@/components/fotos-de-video";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("fotosDeVideo");

export default function PaginaFotosDeVideo() {
  return <FotosDeVideo />;
}

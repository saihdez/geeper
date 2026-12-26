import { PaginaVideoModelo } from "@/components/video-modelo";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("videoModelo");

export default function VideoModelo() {
  return <PaginaVideoModelo />;
}

import { CrearAudio } from "@/components/crear-audio";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("audio");

export default function Audio() {
  return <CrearAudio />;
}

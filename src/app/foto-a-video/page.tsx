import { Suspense } from "react";
import { PaginaFotoVideo } from "@/components/foto-video";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("fotoVideo");

export default function FotoAVideo() {
  return <Suspense><PaginaFotoVideo /></Suspense>;
}

import { Suspense } from "react";
import { PaginaVideoModelo } from "@/components/video-modelo";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("videoModelo");

export default function VideoModelo() {
  return <Suspense><PaginaVideoModelo /></Suspense>;
}

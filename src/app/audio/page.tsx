import { SeccionWorkflows } from "@/components/workflows";
import { Suspense } from "react";
import { CrearAudio } from "@/components/crear-audio";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("audio");

export default function Audio() {
  return <Suspense><SeccionWorkflows seccion="audio"><CrearAudio /></SeccionWorkflows></Suspense>;
}

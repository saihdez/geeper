import { SeccionWorkflows } from "@/components/workflows";
import { Suspense } from "react";
import { QuitarFondo } from "@/components/quitar-fondo";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("quitarFondo");

export default function Fondo() {
  return <Suspense><SeccionWorkflows seccion="fondo"><QuitarFondo /></SeccionWorkflows></Suspense>;
}

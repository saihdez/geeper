import { Suspense } from "react";
import { Musica } from "@/components/musica";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("musica");

export default function Pagina() {
  return <Suspense><Musica /></Suspense>;
}

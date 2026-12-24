import { Suspense } from "react";
import { tituloDe } from "@/i18n/metadatos";
import { Shady } from "@/components/shady";

export const generateMetadata = tituloDe("shady");

export default function Pagina() {
  return <Suspense><Shady /></Suspense>;
}

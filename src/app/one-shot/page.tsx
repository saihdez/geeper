import { Suspense } from "react";
import { PaginaOneShot } from "@/components/one-shot";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("oneShot");

export default function OneShot() {
  return <Suspense><PaginaOneShot /></Suspense>;
}

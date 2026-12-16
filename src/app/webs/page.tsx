import { PaginaWebs } from "@/components/webs";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("webs");

export default function Webs() {
  return <PaginaWebs />;
}

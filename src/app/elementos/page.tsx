import { PaginaElementos } from "@/components/elementos";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("elementos");

export default function Elementos() {
  return <PaginaElementos />;
}

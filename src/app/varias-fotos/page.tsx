import { VariasFotos } from "@/components/varias-fotos";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("variasFotos");

export default function PaginaVariasFotos() {
  return <VariasFotos />;
}

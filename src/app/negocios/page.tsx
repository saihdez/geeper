import { Negocios } from "@/components/negocios";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("negocio");

export default function Pagina() {
  return <Negocios />;
}

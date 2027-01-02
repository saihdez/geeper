import { EditarAMano } from "@/components/editar-a-mano";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("animarTextos");

export default function Pagina() {
  return <EditarAMano que="textos" />;
}

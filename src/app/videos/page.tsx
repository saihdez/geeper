import { ListaProyectos } from "@/components/lista-proyectos";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("videos");

export default function MisVideos() {
  return <ListaProyectos />;
}

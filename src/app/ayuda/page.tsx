import { Ayuda } from "@/components/ayuda";
import { tituloDe } from "@/i18n/metadatos";
import { TUTORIALES_ARTCRAFT } from "@/lib/artcraft-tutoriales";

export const generateMetadata = tituloDe("ayuda");

export default function PaginaAyuda() {
  return <Ayuda tutoriales={TUTORIALES_ARTCRAFT.map(({ slug, titulo, para, video }) => ({ slug, titulo, para, video }))} />;
}

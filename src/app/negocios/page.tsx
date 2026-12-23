import { Negocios } from "@/components/negocios";
import { NegociosWeb } from "@/components/pagina-web";
import { tituloDe } from "@/i18n/metadatos";
import { ES_WEB } from "@/lib/web";

export const generateMetadata = tituloDe("negocio");

export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // En la web los parámetros se leen en el navegador (el sitio es estático).
  if (ES_WEB) return <NegociosWeb />;
  const q = await searchParams;
  return <Negocios nuevoEstilo={"nueva" in q} abrirEstilo={typeof q.estilo === "string" ? q.estilo : undefined} />;
}

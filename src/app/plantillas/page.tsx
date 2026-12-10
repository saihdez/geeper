import { Plantillas } from "@/components/plantillas";
import { PlantillasWeb } from "@/components/pagina-web";
import { ES_WEB } from "@/lib/web";

export default async function Pagina({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  // En la web los parámetros se leen en el navegador (el sitio es estático).
  if (ES_WEB) return <PlantillasWeb />;
  const q = await searchParams;
  return <Plantillas abrirNueva={"nueva" in q} abrirEstilo={typeof q.estilo === "string" ? q.estilo : undefined} />;
}

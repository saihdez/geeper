import { PaginaEscenas3d } from "@/components/escenas-3d";
import { tituloDe } from "@/i18n/metadatos";
import { ES_WEB } from "@/lib/web";

export const generateMetadata = tituloDe("escenas3d");

export default async function Escenas3d({ searchParams }: { searchParams: Promise<{ forma?: string | string[] }> }) {
  // En la web el sitio es estático: no se leen parámetros y se llega a la lista de formas.
  if (ES_WEB) return <PaginaEscenas3d />;
  const { forma } = await searchParams;
  return <PaginaEscenas3d forma={typeof forma === "string" ? forma : undefined} />;
}

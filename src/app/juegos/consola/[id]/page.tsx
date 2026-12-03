import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { notFound } from "next/navigation";
import { JuegoConsola } from "@/components/consola";
import { IdConsola } from "@/lib/consola";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("id");

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="consola" />;
  const { id } = await params;
  if (!IdConsola.safeParse(id).success) notFound();
  return <JuegoConsola id={id} />;
}

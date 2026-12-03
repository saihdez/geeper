import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { notFound } from "next/navigation";
import { Juego } from "@/components/juego";
import { IdJuego } from "@/lib/juegos-texto";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("id");

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="juego" />;
  const { id } = await params;
  if (!IdJuego.safeParse(id).success) notFound();
  return <Juego id={id} />;
}

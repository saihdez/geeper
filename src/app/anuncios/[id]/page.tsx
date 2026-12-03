import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { Campana } from "@/components/anuncios/campana";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("id");

export default async function Pagina({ params }: { params: Promise<{ id: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="campana" />;
  const { id } = await params;
  // key: al pasar de una campaña a otra (p. ej. al duplicar) se monta de cero, sin autoguardados viejos.
  return <Campana key={id} id={id} />;
}

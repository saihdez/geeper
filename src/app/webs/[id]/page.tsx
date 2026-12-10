import { PaginaWeb } from "@/components/pagina-web";
import { VistaWeb } from "@/components/webs";
import { ES_WEB, paramsWeb } from "@/lib/web";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("id");

export default async function UnaWeb({ params }: { params: Promise<{ id: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="web" />;
  const { id } = await params;
  return <VistaWeb key={id} id={id} />;
}

import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { EditorProyecto } from "@/components/editor-proyecto";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("id");

export default async function Proyecto({ params }: { params: Promise<{ id: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="proyecto" />;
  const { id } = await params;
  return <EditorProyecto id={id} />;
}

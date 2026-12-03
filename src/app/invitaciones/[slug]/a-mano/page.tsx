import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { InvitacionAMano } from "@/components/invitacion-a-mano";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("slug");

export default async function AMano({ params }: { params: Promise<{ slug: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="invitacion-a-mano" />;
  const { slug } = await params;
  return <InvitacionAMano slug={slug} />;
}

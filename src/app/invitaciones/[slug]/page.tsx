import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { Suspense } from "react";
import { VistaInvitacion } from "@/components/invitaciones";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("slug");

export default async function Invitacion({ params }: { params: Promise<{ slug: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="invitacion" />;
  const { slug } = await params;
  return (
    <Suspense>
      <VistaInvitacion slug={slug} />
    </Suspense>
  );
}

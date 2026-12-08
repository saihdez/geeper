import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AppCraftAbierta } from "@/components/media";
import { appCraft, versionWeb } from "@/lib/craft-web";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("app");

export default async function Pagina({ params }: { params: Promise<{ app: string }> }) {
  if (ES_WEB) return <PaginaWeb tipo="media-app" />;
  // Lee del disco qué versión está instalada: en cada pedido, no al armar.
  await connection();
  const a = appCraft((await params).app);
  if (!a) notFound();
  return <AppCraftAbierta app={a.app} nombre={a.nombre} version={await versionWeb(a.app)} />;
}

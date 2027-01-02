import { PaginaWeb } from "@/components/pagina-web";
import { ES_WEB, paramsWeb } from "@/lib/web";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { AppCraftAbierta } from "@/components/media";
import { ProgramaIntegrado } from "@/components/programa-integrado";
import { ARTCRAFT } from "@/servicios/artcraft";
import { AVNAC } from "@/lib/avnac";
import { appEscritorio, ESCRITORIO_CRAFT } from "@/lib/craft-escritorio";
import { appCraft, versionWeb } from "@/lib/craft-web";
import { SISTEMA } from "@/lib/plataforma";

// En la web se exporta sólo la del marcador; PaginaWeb lee el valor real de la dirección (src/lib/web.ts).
export const generateStaticParams = paramsWeb("app");

/** El nombre de un programa de escritorio que Geeper sabe abrir, o null. */
function programa(app: string): string | null {
  if (app === AVNAC.id) return AVNAC.nombre;
  if (app === ARTCRAFT.id) return ARTCRAFT.nombre;
  return appEscritorio(app)?.nombre ?? null;
}

export default async function Pagina({ params, searchParams }: {
  params: Promise<{ app: string }>;
  searchParams: Promise<{ importar?: string | string[]; elige?: string | string[] }>;
}) {
  if (ES_WEB) return <PaginaWeb tipo="media-app" />;
  // Lee del disco qué versión está instalada: en cada pedido, no al armar.
  await connection();
  const app = (await params).app;
  const nombre = programa(app);
  if (nombre) {
    const { importar, elige } = await searchParams;
    const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 200) : undefined);
    return <ProgramaIntegrado app={app} nombre={nombre} importar={texto(importar)} elige={texto(elige)} asistente={SISTEMA === "linux" && ESCRITORIO_CRAFT} />;
  }
  const a = appCraft(app);
  if (!a) notFound();
  return <AppCraftAbierta app={a.app} nombre={a.nombre} version={await versionWeb(a.app)} />;
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { JuegosConsola } from "@/components/consola";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("escenas.consola");
  return { title: t("titulo") };
}

export default function Pagina() {
  return <JuegosConsola />;
}

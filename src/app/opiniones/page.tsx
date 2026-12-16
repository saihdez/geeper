import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Opiniones } from "@/components/opiniones";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ajustes.opiniones");
  return { title: t("titulo") };
}

export default function Pagina() {
  return <Opiniones />;
}

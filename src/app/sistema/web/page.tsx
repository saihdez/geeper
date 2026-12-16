import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ConectarWeb } from "@/components/conectar-web";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("ajustes.conectarWeb");
  return { title: t("titulo") };
}

export default function Pagina() {
  return <ConectarWeb />;
}

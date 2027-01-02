import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("anuncios");
  return { title: t("paginas.nuevo") };
}

export default function Seccion({ children }: { children: React.ReactNode }) {
  return children;
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { JuegosPc } from "@/components/juegos-pc";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("escenas.juegosPc");
  return { title: t("titulo") };
}

export default function Pagina() {
  return <JuegosPc />;
}

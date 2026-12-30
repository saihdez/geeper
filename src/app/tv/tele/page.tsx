import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TeleNavegador } from "@/components/tele-navegador";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("ajustes.tele"))("tituloPropia") };
}

export default function Pagina() {
  return <TeleNavegador />;
}

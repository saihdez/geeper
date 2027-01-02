import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Biblioteca } from "@/components/biblioteca";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("biblioteca");

export default async function PaginaBiblioteca() {
  const t = await getTranslations("comun");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <Biblioteca />
    </Suspense>
  );
}

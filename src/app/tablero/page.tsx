import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { TableroIdeas } from "@/components/tablero-ideas";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("tablero");

export default async function Tablero() {
  const t = await getTranslations("comun");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <TableroIdeas />
    </Suspense>
  );
}

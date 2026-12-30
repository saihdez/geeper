import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { EditarMedio } from "@/components/editar-medio";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("biblioteca");

export default async function PaginaEditarMedio() {
  const t = await getTranslations("comun");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <EditarMedio />
    </Suspense>
  );
}

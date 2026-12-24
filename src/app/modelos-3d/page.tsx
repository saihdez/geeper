import { SeccionWorkflows } from "@/components/workflows";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Modelos3d } from "@/components/modelos-3d";
import { tituloDe } from "@/i18n/metadatos";

export const generateMetadata = tituloDe("modelos3d");

export default async function PaginaModelos3d() {
  const t = await getTranslations("comun");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <SeccionWorkflows seccion="modelos-3d"><Modelos3d /></SeccionWorkflows>
    </Suspense>
  );
}

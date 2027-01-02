import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { PaginaWorkflows } from "@/components/workflows";

export default async function Workflows() {
  const t = await getTranslations("escenas.workflows");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <PaginaWorkflows />
    </Suspense>
  );
}

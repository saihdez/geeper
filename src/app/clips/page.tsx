import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PaginaClips } from "@/components/clips";

export default async function Clips() {
  const t = await getTranslations("comun");
  return (
    <Suspense fallback={<p className="text-tenue">{t("cargando")}</p>}>
      <PaginaClips />
    </Suspense>
  );
}

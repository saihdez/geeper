"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { Categoria } from "@/servicios/biblioteca";

/** «Ver todo en la Biblioteca», junto a la lista de lo hecho en cada ventana de crear. */
export function VerEnBiblioteca({ categoria }: { categoria: Categoria }) {
  const t = useTranslations("media.verEnBiblioteca");
  return <Link href={`/biblioteca?c=${categoria}`} className="zona-toque text-sm font-normal text-tenue underline">{t("texto")}</Link>;
}

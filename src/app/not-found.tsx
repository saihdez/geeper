import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Dibujo } from "@/components/dibujo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("errores.noExiste");
  return { title: t("pestana") };
}

export default async function NoEncontrada() {
  const t = await getTranslations("errores.noExiste");
  const tc = await getTranslations("comun");
  return (
    <section className="mx-auto max-w-md py-12 text-center">
      <Dibujo nombre="query" className="mx-auto mb-4 w-64 max-w-full [--hairline-plate:var(--color-fondo)]" />
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <p className="mt-2 text-sm text-tenue">{t("texto")}</p>
      <Link href="/" className="boton boton-primario mt-5">{tc("irAlInicio")}</Link>
    </section>
  );
}

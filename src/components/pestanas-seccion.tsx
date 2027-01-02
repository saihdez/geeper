"use client";
/** Las páginas que comparten una entrada del menú (lib/destinos.ts, `dentroDe`), como pestañas arriba de la página. */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { useTextoDestino } from "@/i18n/destinos";
import { pestanasDe } from "@/lib/destinos";

export function PestanasSeccion() {
  const ruta = usePathname() ?? "/";
  const t = useTranslations("barra");
  const texto = useTextoDestino();
  const pestanas = pestanasDe(ruta);
  const nav = useRef<HTMLElement>(null);
  // En el teléfono no entran todas: la elegida queda a la vista.
  useEffect(() => {
    const aqui = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (nav.current && aqui) nav.current.scrollLeft = aqui.offsetLeft - nav.current.offsetLeft - (nav.current.clientWidth - aqui.offsetWidth) / 2;
  }, [ruta]);
  if (!pestanas.length) return null;
  return (
    <nav ref={nav} aria-label={t("enEstaSeccion")} className="mb-3 max-w-full md:mb-6 overflow-x-auto [scrollbar-width:none]">
      <div className="segmentado w-max">
        {pestanas.map((d) => (
          <Link key={d.id} href={d.ruta} aria-current={d.ruta === ruta || d.seccion === ruta ? "page" : undefined} className="segmento">{texto(d).titulo}</Link>
        ))}
      </div>
    </nav>
  );
}

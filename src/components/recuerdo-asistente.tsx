"use client";
import { useTranslations } from "next-intl";

/** «Lo que recuerdo de…»: las notas de la persona, a la vista y con cómo quitarlas. Va encima de la caja para escribir. */
export function RecuerdoAsistente({ nombre, notas, olvidar }: { nombre: string; notas: string[]; olvidar: (nota: string) => void }) {
  const t = useTranslations("shady.chatPrograma");
  return (
    <details className="shrink-0 border-t border-borde px-4 py-2 text-xs">
      <summary className="cursor-pointer text-tenue">{t("recuerdo", { nombre, n: notas.length })}</summary>
      <ul className="mt-1 max-h-32 overflow-y-auto">
        {notas.map((n) => (
          <li key={n} className="flex items-start gap-2">
            <span className="min-w-0 flex-1 py-1 wrap-break-word">{n}</span>
            <button type="button" className="-my-2 grid size-9 shrink-0 place-items-center text-tenue hover:text-white" aria-label={t("olvidar", { nota: n })} onClick={() => olvidar(n)}>×</button>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-tenue">{t("recuerdoComo")}</p>
    </details>
  );
}

"use client";
/** «¿Cuándo sale?» de «Publicar en redes»: ahora, a buena hora (la elige Geeper por cuenta) o la que la persona ponga. */
import { useTranslations } from "next-intl";
import type { Sugerencia } from "@/lib/mejor-hora";
import { fecha } from "./comun";

export type Cuando = "ahora" | "buena" | "elijo";
export interface HoraSugerida { cuando: string; porque: Sugerencia["porque"] }
export interface FilaHora { id: string; red: string; nombreRed: string; cuenta: string; privacidad: string }

/** Un borrador de Instagram espera en Geeper hasta que la persona lo publique: no tiene hora. */
export const sinHora = (f: Pick<FilaHora, "red" | "privacidad">) => f.red === "instagram" && f.privacidad === "borrador";

const dos = (n: number) => String(n).padStart(2, "0");
/** Una fecha ISO como la pide `datetime-local`, en la hora de la persona. */
export function paraCampo(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}

/** La hora ISO a la que sale; null = ahora mismo, undefined = todavía no se sabe. */
export function horaElegida(cuando: Cuando, f: Pick<FilaHora, "red" | "privacidad">, sugerida: HoraSugerida | undefined, puesta: string | undefined): string | null | undefined {
  if (cuando === "ahora" || sinHora(f)) return null;
  if (cuando === "buena") return sugerida?.cuando;
  const d = new Date(puesta ?? "");
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function CuandoSale({ cuando, cambiar, filas, sugeridas, horas, ponerHora }: {
  cuando: Cuando;
  cambiar: (c: Cuando) => void;
  filas: FilaHora[];
  sugeridas: Record<string, HoraSugerida> | null;
  /** Lo que puso la persona, por cuenta, como lo da `datetime-local`. */
  horas: Record<string, string>;
  ponerHora: (id: string, v: string) => void;
}) {
  const t = useTranslations("ajustes.publicar.cuando");
  const conHora = filas.filter((f) => !sinHora(f));
  return (
    <fieldset className="space-y-3">
      <legend className="etiqueta">{t("titulo")}</legend>
      <div className="grid gap-2 sm:grid-cols-3">
        {(["ahora", "buena", "elijo"] as const).map((v) => (
          <label key={v} className="opcion-tarjeta p-3">
            <input type="radio" name="publicar-cuando" value={v} checked={cuando === v} onChange={() => cambiar(v)} className="sr-only" />
            <span className="block text-sm font-medium">{t(`${v}.nombre`)}</span>
            <span className="block text-xs text-tenue">{t(`${v}.desc`)}</span>
          </label>
        ))}
      </div>
      {cuando !== "ahora" && (
        <ul className="space-y-3 text-sm">
          {filas.map((f) => {
            const s = sugeridas?.[f.id];
            return (
              <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="min-w-0 flex-1 basis-48 break-words"><span className="font-medium">{f.nombreRed}</span> {f.cuenta}</span>
                {sinHora(f) ? <span className="text-xs text-tenue">{t("borrador")}</span>
                  : cuando === "elijo" ? (
                    <input type="datetime-local" className="campo sm:!w-auto" aria-label={t("horaDe", { cuenta: `${f.nombreRed} ${f.cuenta}` })} required value={horas[f.id] ?? ""} onChange={(e) => ponerHora(f.id, e.target.value)} />
                  ) : s ? (
                    <span className="sm:text-right">
                      <span className="block font-medium tabular-nums">{fecha(s.cuando)}</span>
                      <span className="block text-xs text-tenue">{t(`porque.${s.porque}`)}</span>
                    </span>
                  ) : <span className="text-xs text-tenue" role="status">{t("buscando")}</span>}
                {f.red === "youtube" && f.privacidad !== "publico" && <span className="w-full text-xs text-amber-300">{t("youtubePublico")}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {cuando !== "ahora" && conHora.some((f) => f.red !== "youtube") && <p className="text-xs text-tenue">{t("pcEncendida")}</p>}
      {cuando === "buena" && (
        <p className="text-xs text-tenue">{t.rich("fuente", { enlace: (c) => <a className="underline" href="https://zernio.com/social-report" target="_blank" rel="noreferrer">{c}</a> })}</p>
      )}
    </fieldset>
  );
}

"use client";
/** El aviso del editor mientras el video espera el sí a sus dibujos (src/servicios/dibujos.ts). Cada uno abre su escena. */
import { useTranslations } from "next-intl";
import { postJson, useSondeo } from "./comun";

export function RevisarDibujos({ id, escenas, ocupado, hacer }: {
  id: string; escenas: { id: string; indice: number; texto: string; imagen: string }[]; ocupado: boolean;
  hacer: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const t = useTranslations("revisarDibujos");
  const { datos, recargar } = useSondeo<{ espera: boolean }>(`/api/proyectos/${id}/dibujos`, 5000);
  if (!datos?.espera || !escenas.length) return null;
  return (
    <section className="tarjeta space-y-3 border-acento/60 p-4" aria-labelledby="titulo-dibujos">
      <h2 id="titulo-dibujos" className="text-lg font-semibold">{t("titulo")}</h2>
      <p className="text-sm text-tenue">{t("texto")}</p>
      <ol className="flex list-none gap-3 overflow-x-auto p-0 pb-2">
        {escenas.map((e) => (
          <li key={e.id} className="w-28 shrink-0">
            <a href={`#escena-${e.id}`} className="block space-y-1 text-xs" aria-label={t("cambiar", { n: e.indice + 1 })}>
              {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
              <img src={e.imagen} alt="" className="h-36 w-full rounded-[10px] border border-borde bg-fondo object-contain" />
              <span className="line-clamp-2 text-tenue">{e.indice + 1}. {e.texto}</span>
            </a>
          </li>
        ))}
      </ol>
      <button type="button" className="boton boton-primario" disabled={ocupado} onClick={() => void hacer(async () => { await postJson(`/api/proyectos/${id}/dibujos`, {}); await recargar(); }, t("sigue"))}>{t("aprobar")}</button>
    </section>
  );
}

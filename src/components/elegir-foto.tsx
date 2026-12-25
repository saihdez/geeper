"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, pedir } from "./comun";
import { ElegirLugar } from "./elegir-lugar";
import { usePaginado } from "./ventanas";
import { type FotoPh } from "@/lib/polyhaven-catalogo";

/** Cuántas miniaturas entran (PC, teléfono) y con qué forma; con `enFila`, en la PC van en una sola fila. */
function rejilla(vertical: boolean, enFila: boolean): { porPagina: [number, number]; columnas: string; miniatura: string } {
  if (vertical) {
    return enFila
      ? { porPagina: [10, 3], columnas: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-10", miniatura: "aspect-[3/4]" }
      : { porPagina: [6, 3], columnas: "grid-cols-3 sm:grid-cols-4 lg:grid-cols-6", miniatura: "aspect-[9/16]" };
  }
  return enFila
    ? { porPagina: [6, 4], columnas: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6", miniatura: "aspect-[3/2] max-sm:aspect-[2/1]" }
    : { porPagina: [8, 4], columnas: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4", miniatura: "aspect-[3/2]" };
}

/**
 * Elegir una foto real de Poly Haven: primero el lugar (sólo los que traen fotos), después una de las fotos
 * tomadas ahí. `valor` es «<lugar>/<foto>». `vertical` recorta las miniaturas como quedará en un teléfono.
 */
export function ElegirFoto({ valor, cambiar, vertical = false, enFila = false }: { valor: string | null; cambiar: (id: string) => void; vertical?: boolean; /** En la PC, una sola fila de miniaturas. */ enFila?: boolean }) {
  const t = useTranslations("invitaciones.elegirFoto");
  const [lugar, setLugar] = useState<string | null>(valor?.split("/")[0] ?? null);
  const [porLugar, setPorLugar] = useState<Record<string, FotoPh[]>>({});
  const [error, setError] = useState<{ lugar: string; texto: string } | null>(null);
  const { porPagina, columnas, miniatura } = rejilla(vertical, enFila);
  const fotos = lugar ? (porLugar[lugar] ?? null) : null;
  const { pagina, botones } = usePaginado(fotos ?? [], porPagina, lugar ?? "");
  const fallo = lugar && error?.lugar === lugar ? error.texto : null;

  useEffect(() => {
    if (!lugar || porLugar[lugar]) return;
    let vivo = true;
    pedir<{ fotos: FotoPh[] }>(`/api/polyhaven/fotos?lugar=${encodeURIComponent(lugar)}`)
      .then((d) => vivo && setPorLugar((x) => ({ ...x, [lugar]: d.fotos })))
      .catch((e: Error) => vivo && setError({ lugar, texto: e.message }));
    return () => { vivo = false; };
  }, [lugar, porLugar]);

  return (
    <div className="space-y-3">
      {/* Con el lugar elegido sólo se ven sus fotos; queda montado para volver a donde se estaba. */}
      <div className={lugar ? "hidden" : "space-y-1"}>
        <p className="text-sm">{t("paso1")}</p>
        <ElegirLugar valor={lugar} cambiar={setLugar} conFotos enFila={enFila} />
      </div>
      {lugar && (
        <div className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">{t("paso2")}</p>
            <button type="button" className="boton" onClick={() => setLugar(null)}>{t("otroLugar")}</button>
          </div>
          {fallo && <Aviso tipo="error">{fallo}</Aviso>}
          {!fotos && !fallo && <p className="text-xs text-tenue" aria-live="polite">{t("buscando")}</p>}
          {fotos && !fotos.length && <p className="text-xs text-tenue">{t("sinFotos")}</p>}
          {fotos && fotos.length > 0 && (
            <div className={`grid gap-2 ${columnas}`}>
              {pagina.map((f) => (
                <button key={f.id} type="button" aria-pressed={valor === f.id} aria-label={t("foto", { nombre: f.id.split("/")[1] ?? "" })} onClick={() => cambiar(f.id)}
                  className={`overflow-hidden rounded-lg border ${valor === f.id ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.miniatura} alt="" loading="lazy" className={`w-full bg-black/30 object-cover ${miniatura}`} />
                </button>
              ))}
            </div>
          )}
          {botones}
        </div>
      )}
      <p className="text-xs text-tenue">{t("bajaUnaVez")} {t("credito")}</p>
    </div>
  );
}

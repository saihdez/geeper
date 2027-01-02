"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { usePaginado } from "./ventanas";
import { Aviso, pedir } from "./comun";
import { GRUPOS_LUGAR, type GrupoLugar, type RecursoPh } from "@/lib/polyhaven-catalogo";

/**
 * Elegir un lugar en 360° de Poly Haven: grupos arriba y las miniaturas del grupo abajo. Con `conFotos`,
 * sólo los lugares que traen fotos (para `ElegirFoto`) y sin la nota de la descarga del lugar.
 */
export function ElegirLugar({ valor, cambiar, conFotos = false, enFila = false }: { valor: string | null; cambiar: (id: string) => void; conFotos?: boolean; /** Una sola fila: seis en la PC y tres en el teléfono. */ enFila?: boolean }) {
  const t = useTranslations("invitaciones.elegirLugar");
  const [grupo, setGrupo] = useState<GrupoLugar>("estudio");
  const [porGrupo, setPorGrupo] = useState<Partial<Record<GrupoLugar, RecursoPh[]>>>({});
  const [error, setError] = useState<{ grupo: GrupoLugar; texto: string } | null>(null);
  const [elegido, setElegido] = useState<RecursoPh | null>(null);
  const lugares = porGrupo[grupo] ?? null;
  const fallo = error?.grupo === grupo ? error.texto : null;

  useEffect(() => {
    if (porGrupo[grupo]) return;
    let vivo = true;
    pedir<{ lugares: RecursoPh[] }>(`/api/polyhaven/lugares?grupo=${grupo}${conFotos ? "&fotos=1" : ""}`)
      .then((d) => vivo && setPorGrupo((x) => ({ ...x, [grupo]: d.lugares })))
      .catch((e: Error) => vivo && setError({ grupo, texto: e.message }));
    return () => { vivo = false; };
  }, [grupo, porGrupo, conFotos]);

  const { pagina, botones } = usePaginado(lugares ?? [], enFila ? [6, 3] : [8, 4], grupo);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1" role="group" aria-label={t("tipo")}>
        {GRUPOS_LUGAR.map((g) => (
          <button key={g.id} type="button" aria-pressed={grupo === g.id} title={t(`grupos.${g.id}.texto`)} onClick={() => setGrupo(g.id)}
            className={`rounded-full border px-3 py-1 text-xs ${grupo === g.id ? "border-acento bg-acento/10" : "border-borde hover:border-acento/60"}`}>
            {t(`grupos.${g.id}.titulo`)}
          </button>
        ))}
      </div>
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {!lugares && !fallo && <p className="text-xs text-tenue" aria-live="polite">{t("buscando")}</p>}
      {lugares && (
        <div className={`grid gap-2 sm:grid-cols-4 ${enFila ? "grid-cols-3 lg:grid-cols-6" : "grid-cols-2"}`}>
          {pagina.map((l) => (
            <button key={l.id} type="button" aria-pressed={valor === l.id} onClick={() => { setElegido(l); cambiar(l.id); }}
              className={`overflow-hidden rounded-lg border text-left ${valor === l.id ? "border-acento ring-2 ring-acento" : "border-borde hover:border-acento/60"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={l.miniatura} alt="" loading="lazy" className="aspect-[2/1] w-full bg-black/30 object-cover" />
              <span className="block truncate px-2 py-1 text-xs">{l.nombre}</span>
            </button>
          ))}
        </div>
      )}
      {botones}
      {lugares && !lugares.length && <p className="text-xs text-tenue">{conFotos ? t("sinLugaresFotos") : t("sinLugares")}</p>}
      {!conFotos && (
        <p className="text-xs text-tenue">
          {elegido && valor === elegido.id ? <>{elegido.autores.length ? t("elegisteDe", { nombre: elegido.nombre, autores: elegido.autores.join(", ") }) : t("elegiste", { nombre: elegido.nombre })}</> : t("primeraVez")} {t("credito")}
        </p>
      )}
    </div>
  );
}

"use client";
/** La página de internet de una marca: si tiene, dónde está y cómo se ve, para que lo nuevo se le parezca. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SITUACIONES_WEB, type PaginaMarca as Pagina } from "@/lib/memoria";
import type { Negocio } from "@/lib/negocios";
import { AL_CAMBIAR_NEGOCIOS } from "@/lib/perfil-cliente";
import { ES_WEB } from "@/lib/web";
import type { Aspecto } from "@/lib/webs/aspecto";
import { Aviso, pedir, postJson } from "./comun";
import { AL_CAMBIAR_MEMORIA, useMemoria } from "./use-memoria";

type Paginas = Record<string, Pick<Pagina, "situacion" | "url">>;

/** Qué página tiene cada marca (las que se saben). */
export function usePaginas(): Paginas {
  const [paginas, setPaginas] = useState<Paginas>({});
  useEffect(() => {
    if (ES_WEB) return;
    let vivo = true;
    const leer = () => void pedir<{ paginas?: Paginas }>("/api/negocios", { cache: "no-store" }).then((d) => vivo && setPaginas(d.paginas ?? {}), () => undefined);
    leer();
    const avisos = [AL_CAMBIAR_NEGOCIOS, AL_CAMBIAR_MEMORIA];
    for (const a of avisos) window.addEventListener(a, leer);
    return () => {
      vivo = false;
      for (const a of avisos) window.removeEventListener(a, leer);
    };
  }, []);
  return paginas;
}

export const sinProtocolo = (url: string) => url.replace(/^https?:\/\/(www\.)?|\/$/g, "");

function ComoSeVe({ a }: { a: Aspecto }) {
  const t = useTranslations("ajustes.paginaMarca");
  return (
    <div className="max-w-sm space-y-2 rounded-lg border border-borde p-4" style={{ background: a.fondo, color: a.tinta }}>
      <p className="line-clamp-2 break-words text-lg leading-tight" style={{ fontWeight: a.peso, textAlign: a.centrada ? "center" : "left" }}>{a.titulo || t("tituloEjemplo")}</p>
      <div className="flex flex-wrap items-center gap-2" style={{ justifyContent: a.centrada ? "center" : "flex-start" }}>
        <span className="px-3 py-1.5 text-xs font-semibold" style={{ background: a.boton, color: a.sobreBoton, borderRadius: a.radio }}>{a.llamado || t("botonEjemplo")}</span>
        <span className="h-1.5 w-8 rounded-full" style={{ background: a.realce }} aria-hidden="true" />
      </div>
      <p className="text-xs" style={{ color: a.tenue }}>{a.titulos === a.texto ? a.titulos : `${a.titulos} · ${a.texto}`}</p>
    </div>
  );
}

export function PaginaMarca({ negocio }: { negocio: Negocio }) {
  const { datos } = useMemoria();
  if (ES_WEB || datos?.negocio?.id !== negocio.id) return null;
  const p = datos.memoria.pagina;
  return <Formulario key={`${negocio.id}-${p?.situacion}-${p?.url}`} negocio={negocio} pagina={p} />;
}

function Formulario({ negocio, pagina }: { negocio: Negocio; pagina?: Pagina }) {
  const t = useTranslations("ajustes.paginaMarca");
  const { cambiar } = useMemoria();
  const [url, setUrl] = useState(pagina?.url ?? "");
  const [situacion, setSituacion] = useState(pagina?.situacion);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function correr(f: () => Promise<unknown>) {
    setOcupado(true);
    setError(null);
    try {
      await f();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  const elegir = (s: Pagina["situacion"]) => {
    setSituacion(s);
    if (s === "no_tiene" || url) void correr(() => cambiar(negocio.id, { accion: "pagina", pagina: { situacion: s, url: s === "no_tiene" ? "" : url } }));
  };
  const mirar = () => correr(async () => {
    const limpia = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    await cambiar(negocio.id, { accion: "pagina", pagina: { situacion: situacion ?? "propia", url: limpia } });
    await postJson("/api/negocios/pagina", { negocio: negocio.id });
    window.dispatchEvent(new Event(AL_CAMBIAR_MEMORIA));
  });

  return (
    <div className="space-y-3 border-t border-borde pt-3">
      <fieldset className="space-y-2" disabled={ocupado}>
        <legend className="etiqueta">{t("pregunta")}</legend>
        <div className="flex flex-wrap gap-2">
          {SITUACIONES_WEB.map((s) => (
            <button key={s} type="button" className="opcion" aria-pressed={situacion === s} onClick={() => elegir(s)}>{t(`situaciones.${s}`)}</button>
          ))}
        </div>
      </fieldset>
      {situacion && situacion !== "no_tiene" && (
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void mirar(); }}>
          <label className="min-w-0 flex-1 basis-60 text-sm">
            <span className="etiqueta">{t("direccion")}</span>
            <input className="campo" inputMode="url" value={url} maxLength={300} placeholder="mimarca.com" onChange={(e) => setUrl(e.target.value)} />
          </label>
          <button type="submit" className="boton" disabled={ocupado || !url.trim()}>{ocupado ? t("mirando") : pagina?.aspecto ? t("mirarOtraVez") : t("mirar")}</button>
        </form>
      )}
      {pagina?.aspecto && (
        <div className="space-y-2">
          <p className="text-sm text-tenue">{t("asiEs")}</p>
          <ComoSeVe a={pagina.aspecto} />
        </div>
      )}
      {situacion === "no_tiene" && <p className="text-sm text-tenue">{t("sinPagina")}</p>}
      {situacion && <Link className="boton" href="/webs/nueva">{situacion === "no_tiene" ? t("crearla") : t("crearOtra")}</Link>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

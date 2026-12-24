"use client";
/** ShadyAI → Sites: crear o cambiar una página web conversando. Usa las mismas webs y el mismo editor de «Webs». */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ruta } from "@/lib/web";
import { crearSite } from "./shady-sites-cliente";
import { IDEAS, MAX_DESCRIPCION, rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import { Aviso, useSondeo } from "./comun";
import { PartirDeOtraWeb } from "./partir-de-web";
import type { Vista } from "./shady-historial";

export { crearSite };

interface Resumen { id: string; nombre: string; libre: boolean; actualizada: string }

/** Una miniatura de la página: se carga sólo cuando entra en pantalla y no recibe toques. */
function Miniatura({ src, titulo }: { src: string; titulo: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [escala, setEscala] = useState(0.25);
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const medir = () => setEscala(el.clientWidth / 1280);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setVisible(true); io.disconnect(); } });
    io.observe(el);
    return () => { ro.disconnect(); io.disconnect(); };
  }, []);
  return (
    <div ref={caja} className="relative aspect-[16/10] w-full overflow-hidden rounded-lg border border-borde bg-white/5" aria-hidden={!visible}>
      {visible && (
        <iframe title={titulo} src={ruta(src)} tabIndex={-1} loading="lazy" sandbox="allow-scripts"
          className="pointer-events-none absolute left-0 top-0 border-0 bg-white"
          style={{ width: 1280, height: 800, transform: `scale(${escala})`, transformOrigin: "top left" }} />
      )}
    </div>
  );
}

/** `id`: lo abierto dentro de la sección (si hay); `ir`: abrir otra vista de ShadyAI (una conversación, otra sección…). */
export function VistaSites({ id, ir }: { id?: string; ir: (v: Vista) => void }) {
  void id; void ir;
  const t = useTranslations("shadySites");
  const idioma = useLocale();
  const router = useRouter();
  const { datos, error } = useSondeo<{ webs: Resumen[] }>("/api/webs", 30_000);
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  async function crear(e?: React.FormEvent) {
    e?.preventDefault();
    if (ocupado || !texto.trim()) return;
    setOcupado(true);
    setFallo(null);
    try {
      const { enlace } = await crearSite(texto, idioma);
      router.push(enlace);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : String(err));
      setOcupado(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-6">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("pronto")}</p>
      </header>

      <form onSubmit={crear} className="tarjeta space-y-3 p-3 sm:p-4">
        <label htmlFor="sites-describe" className="text-sm font-medium">{t("describe")}</label>
        <textarea ref={campo} id="sites-describe" className="campo" rows={3} maxLength={MAX_DESCRIPCION} value={texto} disabled={ocupado}
          placeholder={t("ejemplo")} onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void crear(); }} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-tenue">{t("ayuda")}</p>
          <button type="submit" className="boton boton-primario" disabled={ocupado || !texto.trim()}>{ocupado ? t("creando") : t("crear")}</button>
        </div>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        <div className="space-y-1.5">
          <p className="text-xs text-tenue">{t("ideas")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {IDEAS.map((i) => (
              <li key={i}>
                <button type="button" className="pastilla-sutil" disabled={ocupado} onClick={() => { setTexto(t(`idea.${i}`)); campo.current?.focus(); }}>{t(`ideaNombre.${i}`)}</button>
              </li>
            ))}
          </ul>
        </div>
      </form>

      <PartirDeOtraWeb />

      <section aria-labelledby="sites-tus" className="space-y-3">
        <h3 id="sites-tus" className="text-sm font-medium">{t("tus")}</h3>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {datos && !datos.webs.length && <p className="text-sm text-tenue">{t("vacio")}</p>}
        <ul className="grid gap-3 sm:grid-cols-2">
          {datos?.webs.map((w) => (
            <li key={w.id} className="tarjeta space-y-2 p-2.5">
              <Miniatura src={`/api/webs/${w.id}/vista?v=${encodeURIComponent(w.actualizada)}`} titulo={t("vistaDe", { nombre: w.nombre })} />
              <p className="truncate text-sm font-medium">{w.nombre}</p>
              <div className="flex flex-wrap gap-2">
                <Link href={rutaEditor(w.id, !w.libre)} className="boton boton-primario">{t("abrir")}</Link>
                <a href={ruta(`/api/webs/${w.id}/vista?v=${encodeURIComponent(w.actualizada)}`)} target="_blank" rel="noopener" className="boton">{t("verla")}</a>
                <Link href={rutaPagina(w.id)} className="boton">{t("ajustes")}</Link>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

"use client";
import { useBorradorIdea } from "./borrador-idea";
/** ShadyAI → Sites: crear o cambiar una página web conversando. Usa las mismas webs y el mismo editor de «Webs». */
import { usePaginado } from "./ventanas";
import { PuntoDePartida } from "./base-web";
import Link from "next/link";
import { encargarWeb, TareasWeb } from "./tareas-web";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { palabrasBusqueda, coincideBusqueda } from "@/lib/busqueda-interfaz";
import { ruta } from "@/lib/web";
import { crearSite } from "./shady-sites-cliente";
import { pedidoDe, enlaceSite, separarReferencia, IDEAS, MAX_DESCRIPCION, rutaEditor, rutaPagina } from "@/servicios/shady/sites";
import type { InfoProducto } from "@/lib/paquetes/catalogo";
import { useProductos } from "./use-productos";
import { Aviso, pedir, useSondeo } from "./comun";
import { PartirDeOtraWeb } from "./partir-de-web";
import type { Vista } from "./shady-historial";

export { crearSite };

interface Resumen { id: string; nombre: string; libre: boolean; actualizada: string; cobertura?: { leidas: number; encontradas: number; omitidas: number } }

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

/** Lo escrito trae una dirección y algo más: la persona elige cuál de los dos vale. */
function TextoConEnlace({ usar, ocupado, cambiar, soloTexto }: { usar: boolean; ocupado: boolean; cambiar: () => void; soloTexto: () => void }) {
  const t = useTranslations("shadySites");
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button type="button" className="boton" disabled={ocupado} onClick={cambiar}>
        {usar ? t("volverTexto") : t("usarEnlace")}
      </button>
      {usar ? <span role="status">{t("soloDireccion")}</span> :
        <button type="button" className="boton" disabled={ocupado} onClick={soloTexto}>{t("soloTexto")}</button>}
    </div>
  );
}

function WebsPublicas({ productos, ocupado, elegir }: { productos: InfoProducto[]; ocupado: boolean; elegir: (url: string) => void }) {
  const t = useTranslations("shadySites");
  const conWeb = productos.filter((p) => p.destino);
  if (!conWeb.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-tenue">
      {t("webPublica")}
      {conWeb.map(({ id, nombre, destino }) =>
        <button key={id} type="button" className="pastilla-sutil" disabled={ocupado}
          onClick={() => elegir(destino)}>{nombre}</button>
      )}
    </div>
  );
}

function Ideas({ productos, ocupado, elegir }: { productos: InfoProducto[]; ocupado: boolean; elegir: (idea: string) => void }) {
  const t = useTranslations("shadySites");
  return (
    <details className="min-w-0 flex-1 text-xs text-tenue">
      <summary className="cursor-pointer">{t("ideas")}</summary>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {productos.map(({ id, nombre }) => <li key={`producto-${id}`}>
          <button type="button" className="pastilla-sutil" disabled={ocupado} onClick={() => elegir(t("ideaProducto", { nombre }))}>{nombre}</button>
        </li>)}
        {IDEAS.map(i => <li key={i}>
          <button type="button" className="pastilla-sutil" disabled={ocupado} onClick={() => elegir(t(`idea.${i}`))}>{t(`ideaNombre.${i}`)}</button>
        </li>)}
      </ul>
    </details>
  );
}

interface Borrado { confirmando: boolean; borrando: boolean; error: string; pedir: () => void; cancelar: () => void; eliminar: () => void }

function ConfirmarBorrado({ nombre, borrado }: { nombre: string; borrado: Borrado }) {
  const t = useTranslations("shadySites");
  return (
    <div className="space-y-2 rounded-lg border border-borde p-3" role="group" aria-label={t("eliminar")}>
      <p className="text-sm">{t("confirmar", { nombre })}</p>
      {borrado.error && <Aviso tipo="error">{borrado.error}</Aviso>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton" disabled={borrado.borrando} onClick={borrado.cancelar}>{t("cancelar")}</button>
        <button type="button" className="boton boton-peligro" disabled={borrado.borrando} onClick={borrado.eliminar}>
          {borrado.borrando ? t("eliminando") : t("papelera")}
        </button>
      </div>
    </div>
  );
}

function WebGuardada({ w, ocupado, esBase, usarBase, borrado }: { w: Resumen; ocupado: boolean; esBase: boolean; usarBase: () => void; borrado: Borrado }) {
  const t = useTranslations("shadySites");
  const fecha = new Intl.DateTimeFormat(useLocale(), { dateStyle: "medium", timeStyle: "short" });
  return (
    <li className="tarjeta space-y-2 p-2.5">
      <Miniatura src={`/api/webs/${w.id}/vista?v=${encodeURIComponent(w.actualizada)}`} titulo={t("vistaDe", { nombre: w.nombre })} />
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{w.nombre}</p>
          {w.cobertura && <p className="text-xs text-tenue">
            {t("cobertura", w.cobertura)}
          </p>}
          <p className="break-all text-xs text-tenue">
            <time dateTime={w.actualizada}>{fecha.format(new Date(w.actualizada))}</time>
          </p>
        </div>
        {!borrado.confirmando && <button type="button" className="boton shrink-0" disabled={borrado.borrando}
          aria-label={t("eliminarCopia",{nombre:w.nombre,id:w.id})}
          onClick={borrado.pedir}>{t("eliminar")}</button>}
      </div>
      {borrado.confirmando ? <ConfirmarBorrado nombre={w.nombre} borrado={borrado} /> : (
        <div className="flex flex-wrap gap-2">
          <Link href={rutaEditor(w.id, !w.libre)} className="boton boton-primario">{t("abrir")}</Link>
          <a href={ruta(`/api/webs/${w.id}/vista?v=${encodeURIComponent(w.actualizada)}`)} target="_blank" rel="noopener" className="boton">{t("verla")}</a>
          <Link href={rutaPagina(w.id)} className="boton">{t("ajustes")}</Link>
          <button type="button" className="boton" disabled={ocupado || esBase}
            onClick={usarBase}>{t("usarBase")}</button>
        </div>
      )}
    </li>
  );
}

/** Las webs guardadas, con buscador y papelera. */
function TusWebs({ webs, error, recargar, ocupado, base, usarBase }: { webs?: Resumen[]; error: string | null; recargar: () => Promise<void>; ocupado: boolean; base: string; usarBase: (id: string) => void }) {
  const t = useTranslations("shadySites");
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const [borrando, setBorrando] = useState(false);
  const [errorBorrar, setErrorBorrar] = useState("");
  const [eliminada, setEliminada] = useState("");

  async function eliminar(w: Resumen) {
    if (borrando || confirmar !== w.id) return;
    setBorrando(true);
    setErrorBorrar("");
    try {
      await pedir(`/api/webs/${encodeURIComponent(w.id)}`, { method: "DELETE" });
      setEliminada(w.nombre);
      setConfirmar(null);
      await recargar();
    } catch (err) {
      setErrorBorrar(err instanceof Error ? err.message : String(err));
    } finally { setBorrando(false); }
  }

  const [consulta, filtrar] = useState("");
  const palabras = palabrasBusqueda(consulta);
  const visibles = webs?.filter(w => coincideBusqueda(palabras, w.nombre, w.id));
  const { pagina, botones } = usePaginado(visibles ?? [], [6, 3], consulta);
  return (
    <section aria-labelledby="sites-tus" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="sites-tus" className="text-sm font-medium">{t("tus")}</h3>
        {((webs?.length ?? 0) >= 3 || consulta) && <input type="search" className="campo min-w-0 max-w-xs"
          aria-label={t("buscar")} placeholder={t("buscar")} value={consulta}
          onChange={e => filtrar(e.target.value)} />}
      </div>
      {webs && palabras.length > 0 && !visibles?.length && <div className="flex flex-wrap items-center gap-2 text-sm text-tenue">
        <span role="status">{t("sinResultados")}</span>
        <button type="button" className="boton" onClick={() => filtrar("")}>{t("verTodas")}</button>
      </div>}
      {eliminada && <p role="status" className="text-sm text-tenue">{t("eliminada", {nombre: eliminada})}</p>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {webs && !webs.length && !palabras.length && <p className="text-sm text-tenue">{t("vacio")}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {pagina.map((w) => (
          <WebGuardada key={w.id} w={w} ocupado={ocupado} esBase={base === w.id} usarBase={() => usarBase(w.id)} borrado={{
            confirmando: confirmar === w.id, borrando, error: errorBorrar, eliminar: () => void eliminar(w), cancelar: () => setConfirmar(null),
            pedir: () => { setConfirmar(w.id); setErrorBorrar(""); setEliminada(""); },
          }} />
        ))}
      </ul>
      {botones}
    </section>
  );
}

/** `id`: lo abierto dentro de la sección (si hay); `ir`: abrir otra vista de ShadyAI (una conversación, otra sección…). */
export function VistaSites({ id, ir }: { id?: string; ir: (v: Vista) => void }) {
  void id; void ir;
  const t = useTranslations("shadySites");
  const idioma = useLocale();
  const { datos, error, recargar } = useSondeo<{ webs: Resumen[] }>("/api/webs", 30_000);
  const productos = useProductos().productos ?? [];
  const [texto, setTexto] = useState("");
  const borrador = useBorradorIdea("sites", texto, setTexto);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const mezcla = separarReferencia(texto);
  const [usarReferencia, elegirReferencia] = useState(false);
  const enlace = mezcla && usarReferencia ? new URL(mezcla.enlace) : enlaceSite(texto);
  const largo = texto.trim().length;
  const [base, elegirBase] = useState("");
  const inicio = useRef<HTMLElement>(null);
  const campo = useRef<HTMLTextAreaElement>(null);

  async function crear(e?: React.FormEvent) {
    e?.preventDefault();
    if (ocupado || enlace || !largo || largo > MAX_DESCRIPCION) return;
    setOcupado(true);
    setFallo(null);
    try {
      await encargarWeb("/api/webs?fondo=sites", pedidoDe(texto, idioma, productos));
      borrador.quitar();
      setTexto("");
      setOcupado(false);
    } catch (err) {
      setFallo(err instanceof Error ? err.message : String(err));
      setOcupado(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-6">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">{t("titulo")}</h2>
      </header>

      <TareasWeb alTerminar={recargar} />
      <section ref={inicio} className="tarjeta scroll-mt-4 space-y-3 p-3 sm:p-4" aria-busy={ocupado}>
        <PuntoDePartida alCopiar={setOcupado} seleccion={[base, elegirBase]} webs={datos?.webs} ocupado={ocupado}>
          <label htmlFor="sites-describe" className="block text-sm font-medium">{t("entrada")}</label>
          <textarea ref={campo} id="sites-describe" form="sites-accion" className="campo" rows={enlace ? 2 : 3}
            maxLength={2000} value={texto} disabled={ocupado} placeholder={t("ejemploUnico")}
            onChange={e => { elegirReferencia(false); setTexto(e.target.value); setFallo(null); }}
            onKeyDown={e => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }} />
          {borrador.aviso}
          {!enlace && <p className="text-right text-xs text-tenue">{largo} / {MAX_DESCRIPCION}</p>}
          {mezcla && <TextoConEnlace usar={usarReferencia} ocupado={ocupado} cambiar={() => elegirReferencia(!usarReferencia)}
            soloTexto={() => { setTexto(mezcla.instrucciones); campo.current?.focus(); }} />}
          {!largo && <WebsPublicas productos={productos} ocupado={ocupado} elegir={url => { setTexto(url); setFallo(null); }} />}
          {enlace ? (
            <PartirDeOtraWeb key={enlace.origin} enlace={enlace.href} alOcupar={setOcupado} />
          ) : (
            <form id="sites-accion" onSubmit={crear} className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Ideas productos={productos} ocupado={ocupado} elegir={idea => { setTexto(idea); setFallo(null); campo.current?.focus(); }} />
                <button type="submit" className="boton boton-primario" disabled={ocupado || !largo || largo > MAX_DESCRIPCION}>
                  {ocupado ? t("creando") : t("crear")}
                </button>
              </div>
              {largo > MAX_DESCRIPCION && <Aviso tipo="error">{t("limite", { max: MAX_DESCRIPCION })}</Aviso>}
              {fallo && <Aviso tipo="error">{fallo}</Aviso>}
            </form>
          )}
        </PuntoDePartida>
      </section>

      <TusWebs webs={datos?.webs} error={error} recargar={recargar} ocupado={ocupado} base={base} usarBase={id => {
        elegirBase(id);
        inicio.current?.querySelector("select")?.focus({ preventScroll: true });
        inicio.current?.scrollIntoView({ block: "start" });
      }} />
    </div>
  );
}

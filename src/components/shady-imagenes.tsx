"use client";
/**
 * ShadyAI → Imágenes: pedir una imagen escribiendo, «Tus imágenes» y «Descubrir» (ideas por tema).
 * Es también la página «Crear una imagen» del menú (/imagen).
 * También exporta `pedirImagen` y `<ImagenDeTrabajo>` para usarlos desde la conversación.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useExplicarError } from "@/i18n/textos";
import { FORMATOS, CANTIDADES, MAX_PEDIDO, type ListaImagenes, type TrabajoImagen } from "@/servicios/shady/imagenes-tipos";
import { pedirImagen, urlDeImagen, type FormatoImagen } from "@/servicios/shady/imagenes-cliente";
import { ideasValidas, segundosDesde, segundosEstimados, TEMAS_IDEAS, textoSegundos, type TemaIdea } from "@/servicios/shady/imagenes-ideas";
import { useSondeo } from "./comun";
import { CabeceraEstudio } from "./estudio-comun";

export { pedirImagen };

const FIN = ["hecho", "fallido", "cancelado", "interrumpido"];

/** Una hora que avanza cada segundo mientras `activo` (para el contador de «lleva X»). */
function useAhora(activo: boolean): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!activo) return;
    const i = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(i);
  }, [activo]);
  return ahora;
}

async function pedirJson(url: string, init?: RequestInit) {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || "");
}

/**
 * Un pedido de imagen: mientras se hace muestra el avance y cuánto lleva; al terminar, la imagen con
 * «Abrir» y «Descargar». Pregunta a Geeper cada pocos segundos; no genera nada por su cuenta.
 */
export function ImagenDeTrabajo({ trabajoId, alTerminar, alPedirDeNuevo }: { trabajoId: string; alTerminar?: (t: TrabajoImagen) => void; alPedirDeNuevo?: (pedido: string) => void }) {
  const t = useTranslations("shadyImagenes");
  const explicar = useExplicarError();
  const { datos, error, recargar } = useSondeo<{ trabajo: TrabajoImagen }>(`/api/shady/imagenes/${encodeURIComponent(trabajoId)}`, (d) => (d && FIN.includes(d.trabajo.estado) ? Infinity : 2500));
  const trabajo = datos?.trabajo ?? null;
  const enCurso = !!trabajo && !FIN.includes(trabajo.estado);
  const ahora = useAhora(enCurso);
  const avisado = useRef(false);
  useEffect(() => {
    if (trabajo && FIN.includes(trabajo.estado) && !avisado.current) {
      avisado.current = true;
      alTerminar?.(trabajo);
    }
  }, [trabajo, alTerminar]);

  if (!trabajo) return <p className="text-sm text-tenue" role="status">{error ? t("trabajo.noEsta") : t("cargando")}</p>;
  const pct = Math.round(Math.min(1, Math.max(0, trabajo.progreso)) * 100);
  const lleva = segundosDesde(trabajo.iniciado ?? trabajo.creado, ahora);

  if (trabajo.estado === "hecho" && trabajo.medios.length) {
    return (
      <div className={`grid gap-2 ${trabajo.medios.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
        {trabajo.medios.map((token, i) => (
          <figure key={token} className="tarjeta m-0 overflow-hidden">
            <a href={urlDeImagen(token)} target="_blank" rel="noreferrer" className="block bg-fondo">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={urlDeImagen(token)} alt={t("trabajo.imagenAlt", { n: i + 1, total: trabajo.medios.length, pedido: trabajo.pedido })} loading="lazy" className="mx-auto max-h-96 w-auto max-w-full object-contain" />
            </a>
            <figcaption className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
              <a className="text-acento underline" href={urlDeImagen(token)} target="_blank" rel="noreferrer">{t("abrir")}</a>
              <a className="text-acento underline" href={urlDeImagen(token, "descargar")} download>{t("descargar")}</a>
            </figcaption>
          </figure>
        ))}
      </div>
    );
  }

  if (!enCurso) {
    const mensaje = trabajo.estado === "fallido" ? explicar(trabajo.error).simple || t("trabajo.fallido") : t(`trabajo.${trabajo.estado === "hecho" ? "fallido" : trabajo.estado}` as "trabajo.fallido");
    return (
      <div className="tarjeta flex flex-wrap items-center gap-3 p-3 text-sm" role="status">
        <span className="min-w-0 flex-1">{mensaje}</span>
        {trabajo.pedido && alPedirDeNuevo && <button type="button" className="boton" onClick={() => alPedirDeNuevo(trabajo.pedido)}>{t("trabajo.pedirDeNuevo")}</button>}
      </div>
    );
  }

  const progresoTrabajo = function () {
    return (
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={t("trabajo.progreso")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={trabajo.estado === "pendiente" ? undefined : pct}>
        <div className={`h-full origin-left bg-acento transition-transform duration-300 ease-out motion-reduce:transition-none ${trabajo.estado === "pendiente" ? "w-1/4 animate-pulse motion-reduce:animate-none" : "w-full"}`} style={trabajo.estado === "pendiente" ? undefined : { transform: `scaleX(${Math.max(4, pct) / 100})` }} />
      </div>
    );
  };

  return (
    <div className="tarjeta space-y-2 p-3 text-sm" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 truncate font-medium">{trabajo.pedido}</span>
        <button type="button" className="boton" onClick={async () => { await pedirJson(`/api/shady/imagenes/${encodeURIComponent(trabajo.id)}`, { method: "DELETE" }).catch(() => {}); await recargar(); }}>{t("trabajo.cancelar")}</button>
      </div>
      {progresoTrabajo()}
      <p className="text-tenue">
        {t(`trabajo.${trabajo.estado === "corriendo" ? "corriendo" : trabajo.estado === "pausado" ? "pausado" : "pendiente"}` as "trabajo.pendiente")}
        {" · "}{t("trabajo.transcurrido", { tiempo: textoSegundos(lleva) })}
        {" · "}{t("trabajo.aprox", { tiempo: textoSegundos(segundosEstimados(trabajo.cantidad)) })}
      </p>
    </div>
  );
}

/** `pagina`: la sección «Crear una imagen» del menú, con el encabezado de las demás páginas. */
export function VistaImagenes({ id, pagina = false }: { id?: string; pagina?: boolean }) {
  const t = useTranslations("shadyImagenes");
  const [pedido, setPedido] = useState("");
  const [formato, setFormato] = useState<FormatoImagen>("cuadrada");
  const [cantidad, setCantidad] = useState<1 | 2 | 4>(1);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const [mios, setMios] = useState<string[]>(id ? [id] : []);
  const [pestana, setPestana] = useState<"tus" | "descubrir">("tus");
  const [tema, setTema] = useState<TemaIdea>(TEMAS_IDEAS[0]);
  const campo = useRef<HTMLTextAreaElement>(null);
  const { datos, error, recargar } = useSondeo<ListaImagenes>("/api/shady/imagenes", (d) => (d?.trabajos.some((x) => !FIN.includes(x.estado)) ? 4000 : 20_000));

  const crear = useCallback(async () => {
    if (enviando || pedido.trim().length < 3) return;
    setEnviando(true);
    setFallo(null);
    try {
      const trabajo = await pedirImagen(pedido.trim(), { formato, cantidad });
      setMios((m) => (m.includes(trabajo) ? m : [trabajo, ...m]));
      setPedido("");
      void recargar();
    } catch (e) {
      setFallo(e instanceof Error ? e.message : "");
    } finally {
      setEnviando(false);
    }
  }, [enviando, pedido, formato, cantidad, recargar]);

  const usar = (texto: string) => {
    setPedido(texto.slice(0, MAX_PEDIDO));
    requestAnimationFrame(() => { campo.current?.focus(); campo.current?.scrollIntoView({ block: "center", behavior: "smooth" }); });
  };

  const enCurso = useMemo(() => (datos?.trabajos ?? []).filter((x) => !FIN.includes(x.estado)).map((x) => x.id), [datos]);
  const visibles = useMemo(() => Array.from(new Set([...mios, ...enCurso])), [mios, enCurso]);
  const sinWan = datos ? !datos.listo : false;

  function formularioImagen() {
    return (
      <form className="tarjeta space-y-3 p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); void crear(); }}>
        <label htmlFor="shady-imagen-pedido" className="sr-only">{t("pedidoEtiqueta")}</label>
        <textarea
          id="shady-imagen-pedido"
          ref={campo}
          className="campo min-h-24 resize-y text-base"
          rows={3}
          maxLength={MAX_PEDIDO}
          value={pedido}
          placeholder={t("pedidoPlaceholder")}
          onChange={(e) => setPedido(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void crear(); } }}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <fieldset className="flex items-center gap-1.5 border-0 p-0">
            <legend className="sr-only">{t("formatoEtiqueta")}</legend>
            {FORMATOS.map((f) => (
              <button key={f} type="button" aria-pressed={formato === f} onClick={() => setFormato(f)} className={`pastilla-sutil ${formato === f ? "bg-white/15 text-white" : ""}`}>{t(`formato.${f}`)}</button>
            ))}
          </fieldset>
          <label className="flex items-center gap-2 text-sm text-tenue">
            <span>{t("cantidadEtiqueta")}</span>
            <select className="campo w-auto py-1" value={cantidad} onChange={(e) => setCantidad(Number(e.target.value) as 1 | 2 | 4)}>
              {CANTIDADES.map((n) => <option key={n} value={n}>{t(`cantidad.${n}`)}</option>)}
            </select>
          </label>
          <span className="ml-auto text-xs text-tenue" aria-hidden="true">{t("letras", { n: pedido.length, max: MAX_PEDIDO })}</span>
          <button type="submit" className="boton boton-primario" disabled={enviando || pedido.trim().length < 3 || sinWan}>{enviando ? t("creando") : t("crear")}</button>
        </div>
        {fallo !== null && <p role="alert" className="text-sm text-red-300">{fallo || t("trabajo.fallido")}</p>}
        {sinWan && (
          <p className="text-sm text-amber-200">
            {t("falta")} <Link className="underline" href="/sistema">{t("abrirSistema")}</Link>
          </p>
        )}
        <p className="text-xs text-tenue">{t("aviso")}</p>
      </form>
    );
  }

  return (
    <div className="mx-auto w-full max-w-4xl flex-1 space-y-5 pb-8">
      {pagina ? <CabeceraEstudio titulo={t("tituloPagina")} texto={t("intro")} /> : (
        <header>
          <h2 className="text-lg font-semibold">{t("titulo")}</h2>
          <p className="text-sm text-tenue">{t("intro")}</p>
        </header>
      )}

      {formularioImagen()}

      {visibles.length > 0 && (
        <section className="space-y-3" aria-label={t("trabajo.progreso")}>
          {visibles.map((tid) => <ImagenDeTrabajo key={tid} trabajoId={tid} alTerminar={() => void recargar()} alPedirDeNuevo={usar} />)}
        </section>
      )}

      <div role="tablist" aria-label={t("pestanas")} className="flex gap-1.5 border-b border-borde pb-2">
        {(["tus", "descubrir"] as const).map((p) => (
          <button key={p} type="button" role="tab" id={`shady-img-tab-${p}`} aria-selected={pestana === p} aria-controls={`shady-img-panel-${p}`} onClick={() => setPestana(p)} className={`pastilla-sutil ${pestana === p ? "bg-white/15 text-white" : ""}`}>
            {p === "tus" ? t("tusImagenes") : t("descubrir")}
          </button>
        ))}
      </div>

      {pestana === "tus" ? (
        <section role="tabpanel" id="shady-img-panel-tus" aria-labelledby="shady-img-tab-tus">
          <GaleriaImagenes datos={datos} error={!!error} usar={usar} alQuitar={recargar} irADescubrir={() => setPestana("descubrir")} />
        </section>
      ) : (
        <section role="tabpanel" id="shady-img-panel-descubrir" aria-labelledby="shady-img-tab-descubrir" className="space-y-3">
          <div role="group" aria-label={t("temasEtiqueta")} className="flex flex-wrap gap-1.5">
            {TEMAS_IDEAS.map((x) => (
              <button key={x} type="button" aria-pressed={tema === x} onClick={() => setTema(x)} className={`pastilla-sutil ${tema === x ? "bg-white/15 text-white" : ""}`}>{t(`temas.${x}`)}</button>
            ))}
          </div>
          <IdeasDelTema tema={tema} usar={(p) => usar(p)} />
        </section>
      )}
    </div>
  );
}

function IdeasDelTema({ tema, usar }: { tema: TemaIdea; usar: (pedido: string) => void }) {
  const t = useTranslations("shadyImagenes");
  const ideas = ideasValidas((t.raw as (k: string) => unknown)(`ideas.${tema}`));
  return (
    <ul className="grid list-none grid-cols-1 gap-2 p-0 sm:grid-cols-2">
      {ideas.map((i) => (
        <li key={i.titulo}>
          <button type="button" onClick={() => usar(i.pedido)} className="tarjeta block w-full p-3 text-left transition-colors duration-150 hover:bg-white/5">
            <span className="block text-sm font-medium">{i.titulo}</span>
            <span className="mt-1 block text-sm text-tenue">{i.pedido}</span>
            <span className="sr-only">{t("usarIdea")}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function GaleriaImagenes({ datos, error, usar, alQuitar, irADescubrir }: { datos: ListaImagenes | null; error: boolean; usar: (p: string) => void; alQuitar: () => Promise<void>; irADescubrir: () => void }) {
  const t = useTranslations("shadyImagenes");
  if (!datos) return <p className="text-sm text-tenue" role="status">{error ? t("errorLista") : t("cargando")}</p>;
  if (!datos.imagenes.length)
    return (
      <div className="tarjeta space-y-3 p-4 text-sm">
        <p className="text-tenue">{t("sinImagenes")}</p>
        <button type="button" className="boton" onClick={irADescubrir}>{t("irADescubrir")}</button>
      </div>
    );
  return (
    <ul className="grid list-none grid-cols-2 gap-2.5 p-0 sm:grid-cols-3">
      {datos.imagenes.map((img) => (
        <li key={img.token} className="tarjeta overflow-hidden">
          <a href={urlDeImagen(img.token)} target="_blank" rel="noreferrer" className="block aspect-square bg-fondo">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={urlDeImagen(img.token, "miniatura")} alt={t("imagenDe", { pedido: img.pedido })} loading="lazy" className="size-full object-cover" />
          </a>
          <div className="space-y-1.5 p-2">
            <p className="line-clamp-2 text-xs text-tenue">{img.pedido}</p>
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <a className="text-acento underline" href={urlDeImagen(img.token, "descargar")} download>{t("descargar")}</a>
              <button type="button" className="text-acento underline" onClick={() => usar(img.pedido)}>{t("repetir")}</button>
              <button type="button" className="text-tenue underline" aria-label={t("quitarEtiqueta")} onClick={async () => { await pedirJson(`/api/shady/imagenes/${encodeURIComponent(img.token)}`, { method: "DELETE" }).catch(() => {}); await alQuitar(); }}>{t("quitar")}</button>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

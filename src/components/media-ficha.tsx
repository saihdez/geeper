"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { Cargando, pedir } from "./comun";
import { ruta } from "@/lib/web";
import type { Ficha, NotaVersion } from "@/lib/ficha-apps";

export type PestanaFicha = "resumen" | "capturas" | "novedades" | "administrar";

const fecha = (iso: string, idioma: string) => (iso ? new Date(iso).toLocaleDateString(idioma, { day: "numeric", month: "long", year: "numeric" }) : "");

/** Texto con **negrita**, `código` y [enlaces](https://…), sin HTML (función pura de render). */
export function enLinea(texto: string): React.ReactNode[] {
  const partes: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\((https:\/\/[^)\s]+)\)|(https:\/\/[^\s)<>]+[^\s)<>.,;:])/g;
  let desde = 0;
  for (let m = re.exec(texto); m; m = re.exec(texto)) {
    if (m.index > desde) partes.push(texto.slice(desde, m.index));
    if (m[1]) partes.push(<strong key={m.index}>{m[1]}</strong>);
    else if (m[2]) partes.push(<code key={m.index} className="rounded bg-white/[.08] px-1 text-[.85em]">{m[2]}</code>);
    else partes.push(<a key={m.index} href={m[4] ?? m[5]} target="_blank" rel="noreferrer" className="break-all text-enlace underline-offset-2 hover:underline">{m[3] ?? m[5]!.replace(/^https:\/\/(github\.com\/)?/, "")}</a>);
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) partes.push(texto.slice(desde));
  return partes;
}

/** Las notas de una versión (Markdown de GitHub) como títulos, listas y párrafos. */
export function NotasMarkdown({ texto }: { texto: string }) {
  const bloques: React.ReactNode[] = [];
  let items: string[] = [];
  const cerrarLista = () => {
    if (items.length) bloques.push(<ul key={`l${bloques.length}`} className="list-disc space-y-1 pl-5">{items.map((t, i) => <li key={i}>{enLinea(t)}</li>)}</ul>);
    items = [];
  };
  for (const crudo of texto.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const l = crudo.trim();
    const titulo = /^#{1,6}\s+(.*)$/.exec(l);
    const item = /^[-*+]\s+(.*)$/.exec(l);
    if (item) { items.push(item[1]!); continue; }
    cerrarLista();
    if (!l) continue;
    if (titulo) bloques.push(<h4 key={bloques.length} className="pt-2 text-sm font-semibold">{enLinea(titulo[1]!)}</h4>);
    else bloques.push(<p key={bloques.length}>{enLinea(l)}</p>);
  }
  cerrarLista();
  return <div className="space-y-2 text-sm leading-relaxed text-texto-2">{bloques}</div>;
}

/** Lo que escribe una IA: con formato, o tal cual si trae bloques de código (ahí los espacios importan). */
export function TextoIa({ texto }: { texto: string }) {
  return texto.includes("```") ? <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{texto}</span> : <NotasMarkdown texto={texto} />;
}

function Galeria({ app, capturas }: { app: string; capturas: Ficha["capturas"] }) {
  const t = useTranslations("media.ficha");
  const [i, setI] = useState(0);
  if (!capturas.length) return <p className="py-10 text-center text-sm text-tenue">{t("sinCapturas")}</p>;
  const c = capturas[Math.min(i, capturas.length - 1)]!;
  const src = (clave: string) => ruta(`/api/media/${app}/captura/${clave}`);
  const mover = (d: number) => setI((i + d + capturas.length) % capturas.length);
  return (
    <div className="space-y-3" onKeyDown={(e) => { if (e.key === "ArrowRight") mover(1); if (e.key === "ArrowLeft") mover(-1); }}>
      <figure className="space-y-2">
        <div className="relative overflow-hidden rounded-[14px] border border-white/[.06] bg-black/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img key={c.clave} src={src(c.clave)} alt={c.leyenda} className="aspect-video w-full animate-cruza object-contain" decoding="async" />
          {capturas.length > 1 && (
            <>
              <button type="button" onClick={() => mover(-1)} aria-label={t("capturaAnterior")}
                className="absolute left-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-transform active:scale-95">‹</button>
              <button type="button" onClick={() => mover(1)} aria-label={t("capturaSiguiente")}
                className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-transform active:scale-95">›</button>
            </>
          )}
        </div>
        <figcaption className="text-center text-sm text-tenue">{c.leyenda}{capturas.length > 1 && <span className="tabular-nums"> · {t("capturaDe", { n: i + 1, total: capturas.length })}</span>}</figcaption>
      </figure>
      {capturas.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t("elegirCaptura")}>
          {capturas.map((o, j) => (
            <button key={o.clave} type="button" onClick={() => setI(j)} aria-pressed={j === i} aria-label={o.leyenda}
              className={`shrink-0 overflow-hidden rounded-[10px] border-2 transition-opacity ${j === i ? "border-[#0a84ff]" : "border-transparent opacity-60 hover:opacity-100"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src(o.clave)} alt="" loading="lazy" decoding="async" className="aspect-video w-32 object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Novedades({ app, instalada }: { app: string; instalada: string | null }) {
  const t = useTranslations("media.ficha");
  const idioma = useLocale();
  const [notas, setNotas] = useState<NotaVersion[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let vivo = true;
    pedir<NotaVersion[]>(`/api/media/${app}/notas`).then((n) => vivo && setNotas(n), () => vivo && setError(true));
    return () => { vivo = false; };
  }, [app]);
  if (error) return <p className="py-10 text-center text-sm text-tenue">{t("novedadesError")}</p>;
  if (!notas) return <Cargando>{t("buscandoNovedades")}</Cargando>;
  if (!notas.length) return <p className="py-10 text-center text-sm text-tenue">{t("sinNotas")}</p>;
  return (
    <ol className="space-y-6">
      {notas.map((n) => (
        <li key={n.version} className="space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <h3 className="text-base font-semibold">{t("version", { version: n.version })}</h3>
            {n.version === instalada && <span className="rounded-full bg-[#30d158]/15 px-2 py-0.5 text-[11px] font-semibold text-verde">{t("laQueTienes")}</span>}
            <span className="text-xs text-tenue">{fecha(n.fecha, idioma)}</span>
            <a href={n.url} target="_blank" rel="noreferrer" className="ml-auto text-xs text-enlace hover:underline">{t("verEnGithub")}</a>
          </div>
          {n.texto ? <NotasMarkdown texto={n.texto} /> : <p className="text-sm text-tenue">{t("sinNotasVersion")}</p>}
        </li>
      ))}
    </ol>
  );
}

/** «Elegir versión»: las publicadas en GitHub; instala la elegida (o vuelve a ella si ya está en disco). */
export function ElegirVersion({ app, instalada, enDisco, elegir }: { app: string; instalada: string | null; enDisco: string[]; elegir: (version: string) => void }) {
  const t = useTranslations("media.apps.admin");
  const [notas, setNotas] = useState<NotaVersion[] | null>(null);
  const [elegida, setElegida] = useState("");
  const id = useId();
  useEffect(() => {
    let vivo = true;
    pedir<NotaVersion[]>(`/api/media/${app}/notas`).then((n) => vivo && setNotas(n), () => vivo && setNotas([]));
    return () => { vivo = false; };
  }, [app]);
  const publicadas = (notas ?? []).map((n) => n.version).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  const opciones = [...new Set([...publicadas, ...enDisco])].filter((v) => v !== instalada)
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
  return (
    <div className="flex flex-wrap items-center gap-2 px-4 py-3">
      <label htmlFor={id} className="mr-auto">{t("elegirVersion")}</label>
      {!notas ? <span className="text-tenue">{t("buscandoVersiones")}</span> : !opciones.length ? <span className="text-tenue">{t("sinOtras")}</span> : (
        <>
          <select id={id} value={elegida} onChange={(e) => setElegida(e.target.value)} className="h-9 rounded-[10px] border border-borde bg-panel px-2 text-base sm:text-sm">
            <option value="">{t("elige")}</option>
            {opciones.map((v) => <option key={v} value={v}>{enDisco.includes(v) ? t("yaBajada", { version: v }) : v}</option>)}
          </select>
          <button type="button" disabled={!elegida} onClick={() => elegir(elegida)} className="h-9 rounded-full bg-white/[.06] px-4 text-sm disabled:opacity-45">{t("usarla")}</button>
        </>
      )}
    </div>
  );
}

const PESTANAS: PestanaFicha[] = ["resumen", "capturas", "novedades", "administrar"];

const ENLACE = "inline-flex h-9 items-center rounded-full bg-white/[.06] px-4 text-sm transition-colors hover:bg-white/10";

/**
 * La ficha de una app (se abre al tocarla en Apps): su encabezado con el botón principal y cuatro
 * pestañas — qué es, capturas, qué cambió en cada versión y cómo administrarla.
 */
export function HojaApp({ app, nombre, accion, editor, version, instalada, icono, boton, administrar, paraGeeper, inicial = "resumen", cerrar }: {
  app: string; nombre: string; accion: string; editor: string; version: string; instalada: string | null;
  icono: React.ReactNode; boton: React.ReactNode; administrar: React.ReactNode; paraGeeper?: string; inicial?: PestanaFicha; cerrar: () => void;
}) {
  const t = useTranslations("media.ficha");
  const dialogo = useRef<HTMLDialogElement>(null);
  const [pestana, setPestana] = useState<PestanaFicha>(inicial);
  const [ficha, setFicha] = useState<Ficha | null>(null);
  const [error, setError] = useState(false);
  const idTitulo = useId();

  useEffect(() => {
    dialogo.current?.showModal();
    let vivo = true;
    pedir<Ficha>(`/api/media/${app}/ficha`).then((f) => vivo && setFicha(f), () => vivo && setError(true));
    return () => { vivo = false; };
  }, [app]);

  const repo = ficha?.repo;
  return createPortal(
    <dialog ref={dialogo} onClose={cerrar} onClick={(e) => { if (e.target === e.currentTarget) dialogo.current?.close(); }} aria-labelledby={idTitulo}
      className="hoja-app m-auto w-[min(64rem,calc(100vw-1.5rem))] overflow-hidden rounded-[20px] border border-white/10 bg-panel p-0 text-texto shadow-2xl shadow-black/60 backdrop:bg-black/55 backdrop:backdrop-blur-sm">
      <div className="flex max-h-[min(88dvh,56rem)] flex-col">
        <header className="flex flex-wrap items-center gap-4 border-b border-white/[.06] p-5 sm:p-6">
          {icono}
          <div className="min-w-0 flex-1">
            <h2 id={idTitulo} className="text-2xl font-semibold leading-tight tracking-[-.02em]">{nombre}</h2>
            <p className="mt-0.5 text-sm text-texto-2">{accion}</p>
            <p className="mt-0.5 text-xs text-tenue">{t("de", { editor, version })}</p>
          </div>
          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="flex min-w-0 flex-1 sm:w-40 sm:flex-none">{boton}</div>
            <button type="button" onClick={() => dialogo.current?.close()} aria-label={t("cerrar")}
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[.06] text-tenue transition-colors hover:bg-white/10 hover:text-white">✕</button>
          </div>
        </header>

        <div className="border-b border-white/[.06] px-5 py-3 sm:px-6">
          <div role="tablist" aria-label={t("sobre", { nombre })} className="segmentado max-w-full flex-nowrap! overflow-x-auto">
            {PESTANAS.map((p) => (
              <button key={p} type="button" role="tab" aria-selected={pestana === p} onClick={() => setPestana(p)} className="segmento shrink-0">
                {t(`pestanas.${p}`)}
              </button>
            ))}
          </div>
        </div>

        <div key={pestana} className="min-h-[18rem] flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6" role="tabpanel" aria-label={t(`pestanas.${pestana}`)}>
          {pestana === "administrar" ? administrar
            : pestana === "novedades" ? <Novedades app={app} instalada={instalada} />
            : error ? <p className="py-10 text-center text-sm text-tenue">{t("fichaError")}</p>
            : !ficha ? <Cargando>{t("cargando")}</Cargando>
            : pestana === "capturas" ? <Galeria app={app} capturas={ficha.capturas} />
            : (
              <div className="space-y-6">
                <div className="space-y-2">
                  {ficha.titular && <p className="text-xl font-semibold leading-snug tracking-[-.01em]">{ficha.titular}</p>}
                  {ficha.acerca && <p className="max-w-3xl text-[.9375rem] leading-relaxed text-texto-2">{ficha.acerca}</p>}
                  {paraGeeper && <p className="max-w-3xl text-sm text-tenue">{t("enGeeper", { texto: paraGeeper })}</p>}
                </div>
                {ficha.capturas[0] && (
                  <button type="button" onClick={() => setPestana("capturas")} className="block w-full overflow-hidden rounded-[14px] border border-white/[.06] bg-black/40" aria-label={t("verCapturas")}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={ruta(`/api/media/${app}/captura/${ficha.capturas[0].clave}`)} alt={ficha.capturas[0].leyenda} className="aspect-[21/9] w-full object-cover" decoding="async" />
                  </button>
                )}
                {ficha.funciones.length > 0 && (
                  <section className="space-y-3">
                    <h3 className="titulo-grupo">{t("quePuedesHacer")}</h3>
                    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
                      {ficha.funciones.map((f) => (
                        <div key={f.titulo} className="space-y-1">
                          <dt className="text-sm font-semibold">{f.titulo}</dt>
                          <dd className="text-sm leading-relaxed text-tenue">{f.texto}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
                {ficha.plataformas && <p className="text-xs text-tenue">{t("funcionaEn", { plataformas: ficha.plataformas })}</p>}
              </div>
            )}
        </div>

        <footer className="flex flex-wrap gap-2 border-t border-white/[.06] px-5 py-4 sm:px-6">
          {ficha?.sitio && <a className={ENLACE} href={ficha.sitio} target="_blank" rel="noreferrer">{t("sitio")}</a>}
          {repo && <a className={ENLACE} href={`https://github.com/${repo}`} target="_blank" rel="noreferrer">{t("codigo")}</a>}
          {repo && <a className={ENLACE} href={`https://github.com/${repo}/releases`} target="_blank" rel="noreferrer">{t("todasVersiones")}</a>}
          {repo && <a className={`${ENLACE} sm:ml-auto`} href={`https://github.com/${repo}/issues`} target="_blank" rel="noreferrer">{t("ayuda")}</a>}
        </footer>
      </div>
    </dialog>,
    document.body,
  );
}

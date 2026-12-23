"use client";
/**
 * «Biblioteca»: al entrar, un menú con una tarjeta por categoría (cuántas cosas hay y la más nueva); al elegir
 * una, sólo lo de esa categoría, con un botón para crear más. Buscar desde el menú busca en todo. Cada tarjeta
 * abre lo suyo (el video, el avatar en su página, la web…). La lista sale de /api/biblioteca/todo.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import type { Categoria, ElementoBiblioteca } from "@/servicios/biblioteca";
import { Aviso, postJson, useSondeo } from "./comun";
import { CabeceraEstudio } from "./estudio-comun";

interface CategoriaV {
  id: Categoria;
  titulo: string;
  crear: { texto: string; ruta: string };
}
interface Datos {
  categorias: CategoriaV[];
  elementos: ElementoBiblioteca[];
  fallaron: string[];
}

const ICONO: Record<Categoria, string> = { videos: "🎬", imagenes: "🖼️", audio: "🎵", avatares: "🧑", "3d": "🧊", clips: "✂️", tableros: "📌", invitaciones: "💌", webs: "🌐", juegos: "🎮" };
/** Cuántas tarjetas se pintan de una vez; «Ver más» suma otra tanda. */
const TANDA = 60;

const fecha = (iso: string, idioma: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getTime() === 0 ? "" : d.toLocaleDateString(idioma, { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
const sinAcentos = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

interface Carpeta { token: string; nombre: string; medios: string[] }
/** Sólo lo que está guardado como archivo suelto (imágenes, audios, modelos 3D…) puede ir a una carpeta. */
const medioDe = (e: ElementoBiblioteca) => (e.clave.startsWith("medio:") ? e.clave.slice(6) : null);

/** Mover algo a una carpeta (o sacarlo): un menú corto al pie de su tarjeta. */
function MoverA({ medio, carpetas, mover }: { medio: string; carpetas: Carpeta[]; mover: (medio: string, carpeta: string | null) => void }) {
  const t = useTranslations("media.biblioteca.carpetas");
  return (
    <select className="mx-3 mb-3 rounded-md border border-borde bg-transparent px-2 py-1 text-xs text-tenue" aria-label={t("mover")} value={carpetas.find((c) => c.medios.includes(medio))?.token ?? ""} onChange={(e) => mover(medio, e.target.value || null)}>
      <option value="">{t("sinCarpeta")}</option>
      {carpetas.map((c) => <option key={c.token} value={c.token}>{c.nombre}</option>)}
    </select>
  );
}

function Tarjeta({ e, categoria, pie }: { e: ElementoBiblioteca; categoria?: string; pie?: React.ReactNode }) {
  const idioma = useLocale();
  const externo = e.abrir.startsWith("/api/");
  return (
    <li className="tarjeta flex flex-col overflow-hidden">
      <a href={e.abrir} {...(externo ? { target: "_blank", rel: "noopener" } : {})} className="group block">
        <div className="grid aspect-video place-items-center overflow-hidden bg-black/30">
          {e.miniatura
            ? // eslint-disable-next-line @next/next/no-img-element
              <img src={e.miniatura} alt="" loading="lazy" className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]" />
            : <span className="text-3xl" aria-hidden="true">{ICONO[e.categoria]}</span>}
        </div>
        <div className="space-y-0.5 p-3">
          <p className="line-clamp-2 text-sm font-medium [overflow-wrap:anywhere]">{e.titulo}</p>
          <p className="text-xs text-tenue">{[categoria, e.detalle, fecha(e.fecha, idioma)].filter(Boolean).join(" · ")}</p>
        </div>
      </a>
      {e.reproducir?.tipo === "audio" && <audio src={e.reproducir.url} controls preload="none" className="w-full px-3 pb-3" />}
      {pie}
    </li>
  );
}

export function Biblioteca() {
  const t = useTranslations("media.biblioteca");
  const tc = useTranslations("media.biblioteca.carpetas");
  const idioma = useLocale();
  const { datos, error } = useSondeo<Datos>("/api/biblioteca/todo", 30_000, undefined, { recordar: true });
  // La categoría vive en la dirección («?c=avatares»): se puede enlazar y volver atrás.
  const params = useSearchParams();
  const router = useRouter();
  const categoria = (params.get("c") ?? "menu") as Categoria | "menu";
  const [busqueda, setBusqueda] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);

  const { datos: guardadas, recargar: recargarCarpetas } = useSondeo<{ carpetas: Carpeta[] }>("/api/biblioteca/carpetas", 60_000);
  const [falloCarpeta, setFalloCarpeta] = useState<string | null>(null);
  const carpetas = useMemo(() => guardadas?.carpetas ?? [], [guardadas]);
  // «?carpeta=<token>» o «?carpeta=ninguna» (lo que está sin ordenar).
  const enCarpeta = params.get("carpeta");
  const carpeta = carpetas.find((c) => c.token === enCarpeta);

  /** Crear, renombrar, borrar o mover; devuelve las carpetas como quedaron, o null si falló. */
  async function organizar(cuerpo: Record<string, unknown>): Promise<Carpeta[] | null> {
    setFalloCarpeta(null);
    try {
      const r = await postJson<{ carpetas: Carpeta[] }>("/api/biblioteca/carpetas", cuerpo);
      await recargarCarpetas();
      return r.carpetas;
    } catch (x) {
      setFalloCarpeta((x as Error).message);
      return null;
    }
  }
  const mover = (medio: string, destino: string | null) => void organizar({ accion: "mover", medio, carpeta: destino });

  const categorias = datos?.categorias ?? [];
  const cuenta = useMemo(() => {
    const c = new Map<string, number>();
    for (const e of datos?.elementos ?? []) c.set(e.categoria, (c.get(e.categoria) ?? 0) + 1);
    return c;
  }, [datos]);
  const visibles = useMemo(() => {
    const q = sinAcentos(busqueda.trim());
    if (enCarpeta) {
      const dentro = new Set(enCarpeta === "ninguna" ? carpetas.flatMap((c) => c.medios) : (carpeta?.medios ?? []));
      return (datos?.elementos ?? []).filter((e) => {
        const m = medioDe(e);
        return !!m && dentro.has(m) !== (enCarpeta === "ninguna") && (!q || sinAcentos(`${e.titulo} ${e.detalle ?? ""}`).includes(q));
      });
    }
    // En el menú no se muestra nada hasta que se busca algo (y entonces se busca en todo).
    if (categoria === "menu" && !q) return [];
    return (datos?.elementos ?? []).filter((e) => (categoria === "menu" || e.categoria === categoria) && (!q || sinAcentos(`${e.titulo} ${e.detalle ?? ""}`).includes(q)));
  }, [datos, categoria, busqueda, enCarpeta, carpeta, carpetas]);
  // El servidor manda las categorías en español: el nombre y el botón de crear salen de los mensajes, por id.
  const traducidas = categorias.map((c) => ({ ...c, titulo: t(`categorias.${c.id}.titulo`), crear: { ...c.crear, texto: t(`categorias.${c.id}.crear`) } }));
  const actual = traducidas.find((c) => c.id === categoria);
  const nombreDe = (id: Categoria) => traducidas.find((c) => c.id === id)?.titulo;

  const ultimo = useMemo(() => ultimosPorCategoria(datos?.elementos ?? []), [datos]);
  const conMiniatura = useMemo(() => {
    const u = new Map<string, string>();
    for (const e of [...(datos?.elementos ?? [])].sort((a, b) => (a.fecha < b.fecha ? 1 : -1))) if (e.miniatura && !u.has(e.categoria)) u.set(e.categoria, e.miniatura);
    return u;
  }, [datos]);

  function elegir(c: Categoria | "menu") {
    setCuantos(TANDA);
    setBusqueda("");
    // push: «Atrás» del navegador vuelve al menú.
    router.push(c === "menu" ? "/biblioteca" : `/biblioteca?c=${c}`, { scroll: false });
  }

  function abrirCarpeta(token: string) {
    setCuantos(TANDA);
    setBusqueda("");
    router.push(`/biblioteca?carpeta=${token}`, { scroll: false });
  }

  async function nuevaCarpeta() {
    const nombre = window.prompt(tc("nombre"))?.trim();
    if (nombre) await organizar({ accion: "crear", nombre });
  }

  function barraCarpetas() {
    const cuantasSin = (() => {
      const dentro = new Set(carpetas.flatMap((c) => c.medios));
      return (datos?.elementos ?? []).filter((e) => { const m = medioDe(e); return !!m && !dentro.has(m); }).length;
    })();
    const vivos = new Set((datos?.elementos ?? []).map(medioDe));
    return (
      <div className="space-y-2">
        <h2 className="titulo-grupo">{tc("titulo")}</h2>
        <ul className="flex flex-wrap gap-2">
          {carpetas.map((c) => <li key={c.token}><button type="button" className="boton max-w-64" onClick={() => abrirCarpeta(c.token)}><span aria-hidden="true">📁</span> <span className="truncate">{c.nombre}</span> <span className="tabular-nums text-tenue">{c.medios.filter((m) => vivos.has(m)).length}</span></button></li>)}
          <li><button type="button" className="boton" onClick={() => abrirCarpeta("ninguna")}>{tc("sinCarpeta")} <span className="tabular-nums text-tenue">{cuantasSin}</span></button></li>
          <li><button type="button" className="boton" onClick={() => void nuevaCarpeta()}>+ {tc("nueva")}</button></li>
        </ul>
      </div>
    );
  }

  function cabeceraCarpeta() {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton py-1 text-sm" onClick={() => elegir("menu")}><span aria-hidden="true">‹</span> {tc("volver")}</button>
        <h2 className="min-w-0 text-xl font-semibold [overflow-wrap:anywhere]">{carpeta?.nombre ?? tc("sinCarpeta")}</h2>
        <span className="text-sm tabular-nums text-tenue">{visibles.length}</span>
        {carpeta && (
          <>
            <button type="button" className="boton" onClick={() => { const nombre = window.prompt(tc("nombre"), carpeta.nombre)?.trim(); if (nombre) void organizar({ accion: "renombrar", carpeta: carpeta.token, nombre }); }}>{tc("renombrar")}</button>
            <button type="button" className="boton boton-peligro" onClick={() => { if (window.confirm(tc("confirmar", { nombre: carpeta.nombre }))) void organizar({ accion: "borrar", carpeta: carpeta.token }).then((r) => r && elegir("menu")); }}>{tc("borrar")}</button>
          </>
        )}
      </div>
    );
  }

  function cabeceraCategoria() {
    return (
      actual ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton py-1 text-sm" onClick={() => elegir("menu")}>
            <span aria-hidden="true">‹</span> {t("todasCategorias")}
          </button>
          <h2 className="text-xl font-semibold"><span aria-hidden="true">{ICONO[actual.id]}</span> {actual.titulo}</h2>
          <span className="text-sm tabular-nums text-tenue">{cuenta.get(actual.id) ?? 0}</span>
          <Link href={actual.crear.ruta} className="boton boton-primario">{actual.crear.texto}</Link>
        </div>
      ) : null
    );
  }

  function buscador() {
    return (
      actual ? (
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setCuantos(TANDA); }} placeholder={t("buscarEn", { categoria: actual.titulo.toLocaleLowerCase(idioma) })}
          aria-label={t("buscarEn", { categoria: actual.titulo.toLocaleLowerCase(idioma) })} className="campo w-full text-base sm:max-w-md sm:text-sm" />
      ) : (
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setCuantos(TANDA); }} placeholder={t("buscarTodo")}
          aria-label={t("buscarTodo")} className="campo w-full text-base sm:max-w-md sm:text-sm" />
      )
    );
  }

  function categoriasMenu() {
    return (
      (datos ? traducidas : []).map((c) => {
        const n = cuenta.get(c.id) ?? 0;
        const u = ultimo.get(c.id);
        const cuando = u ? fecha(u.fecha, idioma) : "";
        const mini = conMiniatura.get(c.id);
        return (
          <li key={c.id} className="tarjeta overflow-hidden">
            <button type="button" onClick={() => elegir(c.id)} className="group block w-full text-left">
              <div className="relative grid aspect-[16/9] place-items-center overflow-hidden bg-black/30 sm:aspect-[16/7]">
                {mini && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mini} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]" />
                )}
                {!mini && <span className="text-3xl sm:text-4xl" aria-hidden="true">{ICONO[c.id]}</span>}
              </div>
              <div className="flex items-center gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium"><span aria-hidden="true">{ICONO[c.id]}</span> {c.titulo}</p>
                  <p className="truncate text-xs text-tenue">{n === 0 ? t("todaviaVacio") : cuando ? t("cuentaConFecha", { n, fecha: cuando }) : t("cuenta", { n })}</p>
                </div>
                <span className="text-tenue transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true">›</span>
              </div>
            </button>
          </li>
        );
      })
    );
  }

  function resultados() {
    return (
      categoria === "menu" && !enCarpeta && !busqueda.trim() ? (
        <ul className="rejilla-tarjetas gap-3 [--min-tarjeta:9.5rem] sm:[--min-tarjeta:16rem]" aria-label={t("categoriasLista")}>
          {categoriasMenu()}
          {!datos && !error && Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[16/9] animate-pulse" aria-hidden="true" />)}
        </ul>
      ) : !datos && !error ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[4/3] animate-pulse" />)}
        </ul>
      ) : visibles.length === 0 ? (
        <div className="tarjeta space-y-3 p-6 text-center">
          <p>{busqueda ? t("nadaConNombre") : enCarpeta ? tc("vacia") : actual ? t("todaviaNoHay", { categoria: actual.titulo.toLocaleLowerCase(idioma) }) : t("todaviaNada")}</p>
          {actual && !busqueda && <Link href={actual.crear.ruta} className="boton boton-primario inline-flex">{actual.crear.texto}</Link>}
        </div>
      ) : (
        <>
          <ul className="rejilla-tarjetas gap-3" style={{ "--min-tarjeta": "15rem" } as React.CSSProperties}>
            {visibles.slice(0, cuantos).map((e) => <Tarjeta key={e.clave} e={e} categoria={categoria === "menu" ? nombreDe(e.categoria) : undefined}
              pie={carpetas.length > 0 && medioDe(e) ? <MoverA medio={medioDe(e)!} carpetas={carpetas} mover={mover} /> : undefined} />)}
          </ul>
          {visibles.length > cuantos && (
            <div className="text-center">
              <button type="button" className="boton" onClick={() => setCuantos((n) => n + TANDA)}>{t("verMas", { n: visibles.length - cuantos })}</button>
            </div>
          )}
        </>
      )
    );
  }

  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />

      {enCarpeta ? cabeceraCarpeta() : cabeceraCategoria()}
      {falloCarpeta && <Aviso tipo="error">{falloCarpeta}</Aviso>}
      {buscador()}
      {error && <Aviso tipo="error">{t("noPudeLeer", { error })}</Aviso>}
      {datos && datos.fallaron.length > 0 && <Aviso tipo="alerta">{t("parteNoLeida")}</Aviso>}

      {resultados()}
      {categoria === "menu" && !enCarpeta && !busqueda.trim() && datos && barraCarpetas()}
      {categoria === "videos" && <p className="text-sm"><Link href="/videos" className="underline">{t("ordenarVideos")}</Link></p>}
    </section>
  );
}

/** Lo más nuevo de cada categoría, para la tarjeta del menú. */
function ultimosPorCategoria(elementos: ElementoBiblioteca[]) {
  const ultimos = new Map<string, ElementoBiblioteca>();
  for (const elemento of elementos) {
    const anterior = ultimos.get(elemento.categoria);
    if (!anterior || elemento.fecha > anterior.fecha) ultimos.set(elemento.categoria, elemento);
  }
  return ultimos;
}

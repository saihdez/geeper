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
          <p className="text-xs text-tenue">{[categoria, e.negocio, e.detalle, fecha(e.fecha, idioma)].filter(Boolean).join(" · ")}</p>
        </div>
      </a>
      {e.reproducir?.tipo === "audio" && <audio src={e.reproducir.url} controls preload="none" className="w-full px-3 pb-3" />}
      {pie}
    </li>
  );
}

type Traducir = ReturnType<typeof useTranslations<"media.biblioteca">>;
type Organizar = (cuerpo: Record<string, unknown>) => Promise<Carpeta[] | null>;

/** Lo que la persona está mirando: una categoría (o el menú), o una carpeta, con lo que escribió en el buscador. */
interface Vista {
  categoria: Categoria | "menu";
  /** El token de la carpeta, «ninguna» (lo que está sin ordenar) o null. */
  enCarpeta: string | null;
  busqueda: string;
}
const esMenu = (v: Vista) => v.categoria === "menu" && !v.enCarpeta && !v.busqueda.trim();

/** Las carpetas guardadas y cómo cambiarlas. */
function useCarpetas() {
  const { datos: guardadas, recargar } = useSondeo<{ carpetas: Carpeta[] }>("/api/biblioteca/carpetas", 60_000);
  const [fallo, setFallo] = useState<string | null>(null);
  const carpetas = useMemo(() => guardadas?.carpetas ?? [], [guardadas]);

  /** Crear, renombrar, borrar o mover; devuelve las carpetas como quedaron, o null si falló. */
  async function organizar(cuerpo: Record<string, unknown>): Promise<Carpeta[] | null> {
    setFallo(null);
    try {
      const r = await postJson<{ carpetas: Carpeta[] }>("/api/biblioteca/carpetas", cuerpo);
      await recargar();
      return r.carpetas;
    } catch (x) {
      setFallo((x as Error).message);
      return null;
    }
  }
  return { carpetas, fallo, organizar };
}

/** Lo que se muestra en esta vista, ya filtrado por la búsqueda. */
function elementosVisibles(elementos: ElementoBiblioteca[], { categoria, enCarpeta, busqueda }: Vista, carpetas: Carpeta[]) {
  const q = sinAcentos(busqueda.trim());
  const coincide = (e: ElementoBiblioteca) => !q || sinAcentos(`${e.titulo} ${e.detalle ?? ""} ${e.negocio ?? ""}`).includes(q);
  if (enCarpeta) {
    const sueltos = enCarpeta === "ninguna";
    const dentro = new Set(sueltos ? carpetas.flatMap((c) => c.medios) : (carpetas.find((c) => c.token === enCarpeta)?.medios ?? []));
    return elementos.filter((e) => {
      const m = medioDe(e);
      return !!m && dentro.has(m) !== sueltos && coincide(e);
    });
  }
  // En el menú no se muestra nada hasta que se busca algo (y entonces se busca en todo).
  if (categoria === "menu" && !q) return [];
  return elementos.filter((e) => (categoria === "menu" || e.categoria === categoria) && coincide(e));
}

function BarraCarpetas({ elementos, carpetas, abrir, organizar }: { elementos: ElementoBiblioteca[]; carpetas: Carpeta[]; abrir: (token: string) => void; organizar: Organizar }) {
  const tc = useTranslations("media.biblioteca.carpetas");
  const vivos = new Set(elementos.map(medioDe));
  const cuantasSin = elementosVisibles(elementos, { categoria: "menu", enCarpeta: "ninguna", busqueda: "" }, carpetas).length;
  async function nuevaCarpeta() {
    const nombre = window.prompt(tc("nombre"))?.trim();
    if (nombre) await organizar({ accion: "crear", nombre });
  }
  return (
    <div className="space-y-2">
      <h2 className="titulo-grupo">{tc("titulo")}</h2>
      <ul className="flex flex-wrap gap-2">
        {carpetas.map((c) => <li key={c.token}><button type="button" className="boton max-w-64" onClick={() => abrir(c.token)}><span aria-hidden="true">📁</span> <span className="truncate">{c.nombre}</span> <span className="tabular-nums text-tenue">{c.medios.filter((m) => vivos.has(m)).length}</span></button></li>)}
        <li><button type="button" className="boton" onClick={() => abrir("ninguna")}>{tc("sinCarpeta")} <span className="tabular-nums text-tenue">{cuantasSin}</span></button></li>
        <li><button type="button" className="boton" onClick={() => void nuevaCarpeta()}>+ {tc("nueva")}</button></li>
      </ul>
    </div>
  );
}

function CabeceraCarpeta({ carpeta, cuantas, volver, organizar }: { carpeta: Carpeta | undefined; cuantas: number; volver: () => void; organizar: Organizar }) {
  const tc = useTranslations("media.biblioteca.carpetas");
  function renombrar(c: Carpeta) {
    const nombre = window.prompt(tc("nombre"), c.nombre)?.trim();
    if (nombre) void organizar({ accion: "renombrar", carpeta: c.token, nombre });
  }
  function borrar(c: Carpeta) {
    if (window.confirm(tc("confirmar", { nombre: c.nombre }))) void organizar({ accion: "borrar", carpeta: c.token }).then((r) => r && volver());
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="boton py-1 text-sm" onClick={volver}><span aria-hidden="true">‹</span> {tc("volver")}</button>
      <h2 className="min-w-0 text-xl font-semibold [overflow-wrap:anywhere]">{carpeta?.nombre ?? tc("sinCarpeta")}</h2>
      <span className="text-sm tabular-nums text-tenue">{cuantas}</span>
      {carpeta && (
        <>
          <button type="button" className="boton" onClick={() => renombrar(carpeta)}>{tc("renombrar")}</button>
          <button type="button" className="boton boton-peligro" onClick={() => borrar(carpeta)}>{tc("borrar")}</button>
        </>
      )}
    </div>
  );
}

function CabeceraCategoria({ actual, cuantas, volver }: { actual: CategoriaV; cuantas: number; volver: () => void }) {
  const t = useTranslations("media.biblioteca");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="boton py-1 text-sm" onClick={volver}>
        <span aria-hidden="true">‹</span> {t("todasCategorias")}
      </button>
      <h2 className="text-xl font-semibold"><span aria-hidden="true">{ICONO[actual.id]}</span> {actual.titulo}</h2>
      <span className="text-sm tabular-nums text-tenue">{cuantas}</span>
      <Link href={actual.crear.ruta} className="boton boton-primario">{actual.crear.texto}</Link>
    </div>
  );
}

/** Lo que resume una categoría en el menú: cuántas cosas hay, la más nueva y la última que tiene imagen. */
interface ResumenCategoria { n: number; ultimo?: ElementoBiblioteca; miniatura?: string }

function TarjetaCategoria({ c, resumen: { n, ultimo, miniatura }, elegir }: { c: CategoriaV; resumen: ResumenCategoria; elegir: (c: Categoria) => void }) {
  const t = useTranslations("media.biblioteca");
  const idioma = useLocale();
  const cuando = ultimo ? fecha(ultimo.fecha, idioma) : "";
  return (
    <li className="tarjeta overflow-hidden">
      <button type="button" onClick={() => elegir(c.id)} className="group block w-full text-left">
        <div className="relative grid aspect-[16/9] place-items-center overflow-hidden bg-black/30 sm:aspect-[16/7]">
          {miniatura && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={miniatura} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.03]" />
          )}
          {!miniatura && <span className="text-3xl sm:text-4xl" aria-hidden="true">{ICONO[c.id]}</span>}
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
}

function MenuCategorias({ categorias, resumenDe, cargando, elegir }: { categorias: CategoriaV[]; resumenDe: (id: Categoria) => ResumenCategoria; cargando: boolean; elegir: (c: Categoria) => void }) {
  const t = useTranslations("media.biblioteca");
  return (
    <ul className="rejilla-tarjetas gap-3 [--min-tarjeta:9.5rem] sm:[--min-tarjeta:16rem]" aria-label={t("categoriasLista")}>
      {categorias.map((c) => <TarjetaCategoria key={c.id} c={c} resumen={resumenDe(c.id)} elegir={elegir} />)}
      {cargando && Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[16/9] animate-pulse" aria-hidden="true" />)}
    </ul>
  );
}

function SinResultados({ vista, actual }: { vista: Vista; actual: CategoriaV | undefined }) {
  const t = useTranslations("media.biblioteca");
  const idioma = useLocale();
  const texto = () => {
    if (vista.busqueda) return t("nadaConNombre");
    if (vista.enCarpeta) return t("carpetas.vacia");
    return actual ? t("todaviaNoHay", { categoria: actual.titulo.toLocaleLowerCase(idioma) }) : t("todaviaNada");
  };
  return (
    <div className="tarjeta space-y-3 p-6 text-center">
      <p>{texto()}</p>
      {actual && !vista.busqueda && <Link href={actual.crear.ruta} className="boton boton-primario inline-flex">{actual.crear.texto}</Link>}
    </div>
  );
}

function ListaElementos({ visibles, cuantos, verMas, nombreDe, carpetas, mover }: {
  visibles: ElementoBiblioteca[];
  cuantos: number;
  verMas: () => void;
  /** El nombre de la categoría de cada cosa, cuando en la lista hay de varias. */
  nombreDe: (id: Categoria) => string | undefined;
  carpetas: Carpeta[];
  mover: (medio: string, carpeta: string | null) => void;
}) {
  const t = useTranslations("media.biblioteca");
  const pie = (e: ElementoBiblioteca) => {
    const medio = medioDe(e);
    return carpetas.length > 0 && medio ? <MoverA medio={medio} carpetas={carpetas} mover={mover} /> : undefined;
  };
  return (
    <>
      <ul className="rejilla-tarjetas gap-3" style={{ "--min-tarjeta": "15rem" } as React.CSSProperties}>
        {visibles.slice(0, cuantos).map((e) => <Tarjeta key={e.clave} e={e} categoria={nombreDe(e.categoria)} pie={pie(e)} />)}
      </ul>
      {visibles.length > cuantos && (
        <div className="text-center">
          <button type="button" className="boton" onClick={verMas}>{t("verMas", { n: visibles.length - cuantos })}</button>
        </div>
      )}
    </>
  );
}

/** El servidor manda las categorías en español: el nombre y el botón de crear salen de los mensajes, por id. */
const traducir = (categorias: CategoriaV[], t: Traducir): CategoriaV[] =>
  categorias.map((c) => ({ ...c, titulo: t(`categorias.${c.id}.titulo`), crear: { ...c.crear, texto: t(`categorias.${c.id}.crear`) } }));

export function Biblioteca() {
  const t = useTranslations("media.biblioteca");
  const idioma = useLocale();
  const { datos, error } = useSondeo<Datos>("/api/biblioteca/todo", 30_000, undefined, { recordar: true });
  // La categoría vive en la dirección («?c=avatares»): se puede enlazar y volver atrás.
  const params = useSearchParams();
  const router = useRouter();
  const categoria = (params.get("c") ?? "menu") as Categoria | "menu";
  // «?carpeta=<token>» o «?carpeta=ninguna» (lo que está sin ordenar).
  const enCarpeta = params.get("carpeta");
  const [busqueda, setBusqueda] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);
  const { carpetas, fallo, organizar } = useCarpetas();

  const vista = useMemo<Vista>(() => ({ categoria, enCarpeta, busqueda }), [categoria, enCarpeta, busqueda]);
  const [negocio, elegirNegocio] = useState(() => "");
  const negocios = useMemo(() => new Map((datos?.elementos ?? []).flatMap((e) => e.negocioId ? [[e.negocioId, e.negocio ?? e.negocioId] as const] : [])), [datos]);
  const elementos = useMemo(() => (datos?.elementos ?? []).filter((e) => !negocio || e.negocioId === negocio), [datos, negocio]);
  const visibles = useMemo(() => elementosVisibles(elementos, vista, carpetas), [elementos, vista, carpetas]);
  const resumenes = useMemo(() => resumirCategorias(elementos), [elementos]);
  const resumenDe = (id: Categoria) => resumenes.get(id) ?? { n: 0 };
  const categorias = traducir(datos?.categorias ?? [], t);
  const actual = categorias.find((c) => c.id === categoria);
  const cargando = !datos && !error;

  function buscar(texto: string) {
    setCuantos(TANDA);
    setBusqueda(texto);
  }
  function ir(ruta: string) {
    buscar("");
    // push: «Atrás» del navegador vuelve al menú.
    router.push(ruta, { scroll: false });
  }
  const volver = () => ir("/biblioteca");

  function cabecera() {
    if (enCarpeta) return <CabeceraCarpeta carpeta={carpetas.find((c) => c.token === enCarpeta)} cuantas={visibles.length} volver={volver} organizar={organizar} />;
    return actual ? <CabeceraCategoria actual={actual} cuantas={resumenDe(actual.id).n} volver={volver} /> : null;
  }

  function resultados() {
    if (esMenu(vista)) return <MenuCategorias categorias={categorias} resumenDe={resumenDe} cargando={cargando} elegir={(c) => ir(`/biblioteca?c=${c}`)} />;
    if (cargando) {
      return (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[4/3] animate-pulse" />)}
        </ul>
      );
    }
    if (visibles.length === 0) return <SinResultados vista={vista} actual={actual} />;
    return (
      <ListaElementos visibles={visibles} cuantos={cuantos} verMas={() => setCuantos((n) => n + TANDA)} carpetas={carpetas}
        nombreDe={(id) => (categoria === "menu" ? categorias.find((c) => c.id === id)?.titulo : undefined)}
        mover={(medio, carpeta) => void organizar({ accion: "mover", medio, carpeta })} />
    );
  }

  const textoBuscar = actual ? t("buscarEn", { categoria: actual.titulo.toLocaleLowerCase(idioma) }) : t("buscarTodo");
  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />

      {cabecera()}
      {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      {negocios.size > 0 && (
        <select className="campo w-full sm:max-w-xs" aria-label={t("todosNegocios")} value={negocio} onChange={(e) => { elegirNegocio(e.target.value); setCuantos(TANDA); }}>
          <option value="">{t("todosNegocios")}</option>
          {[...negocios].map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
        </select>
      )}
      <input type="search" value={busqueda} onChange={(e) => buscar(e.target.value)} placeholder={textoBuscar} aria-label={textoBuscar} className="campo w-full text-base sm:max-w-md sm:text-sm" />
      {error && <Aviso tipo="error">{t("noPudeLeer", { error })}</Aviso>}
      {datos && datos.fallaron.length > 0 && <Aviso tipo="alerta">{t("parteNoLeida")}</Aviso>}

      {resultados()}
      {esMenu(vista) && datos && <BarraCarpetas elementos={elementos} carpetas={carpetas} abrir={(token) => ir(`/biblioteca?carpeta=${token}`)} organizar={organizar} />}
      {categoria === "videos" && <p className="text-sm"><Link href="/videos" className="underline">{t("ordenarVideos")}</Link></p>}
    </section>
  );
}

/** El resumen de cada categoría que tiene algo, para las tarjetas del menú. */
function resumirCategorias(elementos: ElementoBiblioteca[]) {
  const resumenes = new Map<Categoria, ResumenCategoria>();
  const ultimos = ultimosPorCategoria(elementos);
  const miniaturas = new Map<Categoria, string>();
  for (const e of [...elementos].sort((a, b) => (a.fecha < b.fecha ? 1 : -1))) if (e.miniatura && !miniaturas.has(e.categoria)) miniaturas.set(e.categoria, e.miniatura);
  for (const { categoria } of elementos) {
    const n = (resumenes.get(categoria)?.n ?? 0) + 1;
    resumenes.set(categoria, { n, ultimo: ultimos.get(categoria), miniatura: miniaturas.get(categoria) });
  }
  return resumenes;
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

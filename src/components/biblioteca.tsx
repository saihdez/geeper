"use client";
/**
 * «Biblioteca»: al entrar, un menú con una tarjeta por categoría (cuántas cosas hay y la más nueva); al elegir
 * una, sólo lo de esa categoría, con un botón para crear más. Buscar desde el menú busca en todo. Cada tarjeta
 * abre lo suyo (el video, el avatar en su página, la web…). La lista sale de /api/biblioteca/todo.
 */
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import type { Categoria, ElementoBiblioteca } from "@/lib/biblioteca";
import { Aviso, useSondeo } from "./comun";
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

const fecha = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) || d.getTime() === 0 ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
};
const sinAcentos = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function Tarjeta({ e, categoria }: { e: ElementoBiblioteca; categoria?: string }) {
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
          <p className="text-xs text-tenue">{[categoria, e.detalle, fecha(e.fecha)].filter(Boolean).join(" · ")}</p>
        </div>
      </a>
      {e.reproducir?.tipo === "audio" && <audio src={e.reproducir.url} controls preload="none" className="w-full px-3 pb-3" />}
    </li>
  );
}

export function Biblioteca() {
  const { datos, error } = useSondeo<Datos>("/api/biblioteca/todo", 30_000, undefined, { recordar: true });
  // La categoría vive en la dirección («?c=avatares»): se puede enlazar y volver atrás.
  const params = useSearchParams();
  const router = useRouter();
  const categoria = (params.get("c") ?? "menu") as Categoria | "menu";
  const [busqueda, setBusqueda] = useState("");
  const [cuantos, setCuantos] = useState(TANDA);

  const categorias = datos?.categorias ?? [];
  const cuenta = useMemo(() => {
    const c = new Map<string, number>();
    for (const e of datos?.elementos ?? []) c.set(e.categoria, (c.get(e.categoria) ?? 0) + 1);
    return c;
  }, [datos]);
  const visibles = useMemo(() => {
    const q = sinAcentos(busqueda.trim());
    // En el menú no se muestra nada hasta que se busca algo (y entonces se busca en todo).
    if (categoria === "menu" && !q) return [];
    return (datos?.elementos ?? []).filter((e) => (categoria === "menu" || e.categoria === categoria) && (!q || sinAcentos(`${e.titulo} ${e.detalle ?? ""}`).includes(q)));
  }, [datos, categoria, busqueda]);
  const actual = categorias.find((c) => c.id === categoria);
  const nombreDe = (id: Categoria) => categorias.find((c) => c.id === id)?.titulo;

  /** Lo más nuevo de cada categoría, para la tarjeta del menú. */
  const ultimo = useMemo(() => {
    const u = new Map<string, ElementoBiblioteca>();
    for (const e of datos?.elementos ?? []) {
      const ya = u.get(e.categoria);
      if (!ya || e.fecha > ya.fecha) u.set(e.categoria, e);
    }
    return u;
  }, [datos]);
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

  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo="Biblioteca" texto="Todo lo que hiciste con Geeper, por tipo. Elige una categoría para ver lo que hay y crear más." />

      {actual ? (
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="boton py-1 text-sm" onClick={() => elegir("menu")}>
            <span aria-hidden="true">‹</span> Todas las categorías
          </button>
          <h2 className="text-xl font-semibold"><span aria-hidden="true">{ICONO[actual.id]}</span> {actual.titulo}</h2>
          <span className="text-sm tabular-nums text-tenue">{cuenta.get(actual.id) ?? 0}</span>
          <Link href={actual.crear.ruta} className="boton boton-primario">{actual.crear.texto}</Link>
        </div>
      ) : null}
      {actual ? (
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setCuantos(TANDA); }} placeholder={`Buscar en ${actual.titulo.toLowerCase()}`}
          aria-label={`Buscar en ${actual.titulo.toLowerCase()}`} className="campo w-full text-base sm:max-w-md sm:text-sm" />
      ) : (
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setCuantos(TANDA); }} placeholder="Buscar en toda la biblioteca"
          aria-label="Buscar en toda la biblioteca" className="campo w-full text-base sm:max-w-md sm:text-sm" />
      )}
      {error && <Aviso tipo="error">No pude leer la biblioteca: {error}</Aviso>}
      {datos && datos.fallaron.length > 0 && <Aviso tipo="alerta">Una parte no se pudo leer esta vez y no aparece. Prueba de nuevo en un momento.</Aviso>}

      {categoria === "menu" && !busqueda.trim() ? (
        <ul className="rejilla-tarjetas gap-3 [--min-tarjeta:9.5rem] sm:[--min-tarjeta:16rem]" aria-label="Categorías">
          {(datos ? categorias : []).map((c) => {
            const n = cuenta.get(c.id) ?? 0;
            const u = ultimo.get(c.id);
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
                      <p className="truncate text-xs text-tenue">{n === 0 ? "Todavía vacío" : `${n} ${n === 1 ? "cosa" : "cosas"}${u && fecha(u.fecha) ? ` · lo último, ${fecha(u.fecha)}` : ""}`}</p>
                    </div>
                    <span className="text-tenue transition-transform duration-150 group-hover:translate-x-0.5" aria-hidden="true">›</span>
                  </div>
                </button>
              </li>
            );
          })}
          {!datos && !error && Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[16/9] animate-pulse" aria-hidden="true" />)}
        </ul>
      ) : !datos && !error ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[4/3] animate-pulse" />)}
        </ul>
      ) : visibles.length === 0 ? (
        <div className="tarjeta space-y-3 p-6 text-center">
          <p>{busqueda ? "No encontré nada con ese nombre." : actual ? `Todavía no hay ${actual.titulo.toLowerCase()}.` : "Todavía no hiciste nada."}</p>
          {actual && !busqueda && <Link href={actual.crear.ruta} className="boton boton-primario inline-flex">{actual.crear.texto}</Link>}
        </div>
      ) : (
        <>
          <ul className="rejilla-tarjetas gap-3" style={{ "--min-tarjeta": "15rem" } as React.CSSProperties}>
            {visibles.slice(0, cuantos).map((e) => <Tarjeta key={e.clave} e={e} categoria={categoria === "menu" ? nombreDe(e.categoria) : undefined} />)}
          </ul>
          {visibles.length > cuantos && (
            <div className="text-center">
              <button type="button" className="boton" onClick={() => setCuantos((n) => n + TANDA)}>Ver más ({visibles.length - cuantos})</button>
            </div>
          )}
        </>
      )}
      {categoria === "videos" && <p className="text-sm"><Link href="/videos" className="underline">Ordenar, buscar y borrar tus videos en Mis videos</Link></p>}
    </section>
  );
}

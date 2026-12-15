"use client";
/**
 * «Biblioteca»: todo lo que hiciste, por categorías, con un botón para crear más de cada cosa. Cada tarjeta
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
  const categoria = (params.get("c") ?? "todo") as Categoria | "todo";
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
    return (datos?.elementos ?? []).filter((e) => (categoria === "todo" || e.categoria === categoria) && (!q || sinAcentos(`${e.titulo} ${e.detalle ?? ""}`).includes(q)));
  }, [datos, categoria, busqueda]);
  const actual = categorias.find((c) => c.id === categoria);
  const nombreDe = (id: Categoria) => categorias.find((c) => c.id === id)?.titulo;

  function elegir(c: Categoria | "todo") {
    setCuantos(TANDA);
    router.replace(c === "todo" ? "/biblioteca" : `/biblioteca?c=${c}`, { scroll: false });
  }

  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo="Biblioteca" texto="Todo lo que hiciste con Geeper, ordenado por tipo. Toca algo para abrirlo, o crea algo nuevo desde aquí." />

      <div className="flex flex-wrap gap-2" role="group" aria-label="Crear algo nuevo">
        {(actual ? [actual] : categorias).map((c) => (
          <Link key={c.id} href={c.crear.ruta} className={actual ? "boton boton-primario" : "boton py-1 text-sm"}>
            <span aria-hidden="true">{ICONO[c.id]}</span> {c.crear.texto}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Categorías">
          {[{ id: "todo" as const, titulo: "Todo" }, ...categorias].map((c) => {
            const n = c.id === "todo" ? (datos?.elementos.length ?? 0) : (cuenta.get(c.id) ?? 0);
            if (c.id !== "todo" && n === 0 && categoria !== c.id) return null;
            const activa = categoria === c.id;
            return (
              <button key={c.id} type="button" role="tab" aria-selected={activa} onClick={() => elegir(c.id)}
                className={`rounded-full border px-3 py-1 text-sm transition-colors duration-150 ${activa ? "border-sky-500 bg-sky-500/15 text-white" : "border-borde text-tenue hover:text-white"}`}>
                {c.titulo} <span className="tabular-nums text-xs opacity-70">{n}</span>
              </button>
            );
          })}
        </div>
        <input type="search" value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setCuantos(TANDA); }} placeholder="Buscar por nombre"
          aria-label="Buscar en la biblioteca" className="campo ml-auto w-full text-base sm:w-64 sm:text-sm" />
      </div>

      {error && <Aviso tipo="error">No pude leer la biblioteca: {error}</Aviso>}
      {datos && datos.fallaron.length > 0 && <Aviso tipo="alerta">Una parte no se pudo leer esta vez y no aparece. Prueba de nuevo en un momento.</Aviso>}

      {!datos && !error ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <li key={i} className="tarjeta aspect-[4/3] animate-pulse" />)}
        </ul>
      ) : visibles.length === 0 ? (
        <div className="tarjeta space-y-3 p-6 text-center">
          <p>{busqueda ? "No encontré nada con ese nombre." : actual ? `Todavía no hay ${actual.titulo.toLowerCase()}.` : "Todavía no hiciste nada. ¡Empieza por algo!"}</p>
          {actual && !busqueda && <Link href={actual.crear.ruta} className="boton boton-primario inline-flex">{actual.crear.texto}</Link>}
        </div>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visibles.slice(0, cuantos).map((e) => <Tarjeta key={e.clave} e={e} categoria={categoria === "todo" ? nombreDe(e.categoria) : undefined} />)}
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

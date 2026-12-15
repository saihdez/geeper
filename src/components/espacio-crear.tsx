"use client";
/**
 * La portada: «¿Qué vas a crear hoy?» y las herramientas de Geeper en tarjetas, por grupo (Crear, Editar,
 * Extras, Publicar), con un botón a «Mis videos» (/videos). Cada tarjeta lleva a algo que ya funciona (src/lib/herramientas-inicio.ts); las
 * que abren un programa aparte (ArtCraft, Avnac) lo abren desde aquí y dicen qué elegir dentro.
 */
import Link from "next/link";
import { useState } from "react";
import { AvisoEstudio, useEstudio } from "./aviso-estudio";
import { pedir, useSondeo } from "./comun";
import { GRUPOS_HERRAMIENTAS, herramientasDe, type Herramienta } from "@/lib/herramientas-inicio";

interface FilaMedia { app: string; nombre: string; instalada: string | null }

const NOMBRE_PROGRAMA: Record<string, string> = { artcraft: "ArtCraft", avnac: "Avnac Studio" };

/** Qué falta para usar la herramienta: `null` si está lista (o si todavía no se sabe). */
export function faltaInstalar(h: Herramienta, media: FilaMedia[] | null): string | null {
  const app = h.escritorio?.app ?? h.app;
  if (!app || !media) return null;
  const fila = media.find((m) => m.app === app);
  if (!fila || fila.instalada) return null;
  return `Se instala una vez (${fila.nombre})`;
}

function Icono({ d, className = "size-5" }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

function Contenido({ h, falta }: { h: Herramienta; falta: string | null }) {
  return (
    <>
      <span className="grid size-10 shrink-0 place-items-center rounded-[4px] border" style={{ color: h.color, borderColor: `${h.color}59`, background: `${h.color}1f` }}>
        <Icono d={h.icono} />
      </span>
      <span className="min-w-0 flex-1 space-y-1.5">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold uppercase leading-tight tracking-[.01em] text-white">{h.titulo}</span>
          {h.insignia && (
            <span className="rounded-[3px] border border-sky-700/70 px-1.5 py-px font-mono text-[10px] uppercase tracking-[.12em] text-sky-300">
              {h.insignia === "nuevo" ? "Nuevo" : "Beta"}
            </span>
          )}
        </span>
        <span className="block text-sm leading-relaxed text-tenue">{h.texto}</span>
        {(falta || h.escritorio) && (
          <span className="block text-xs text-tenue/80">
            {falta ?? `Se abre en ${NOMBRE_PROGRAMA[h.escritorio!.app]}${h.escritorio!.donde ? `: elige «${h.escritorio!.donde}»` : ""}`}
          </span>
        )}
      </span>
      <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-borde text-tenue transition-colors group-hover:border-white/40 group-hover:text-white">
        <Icono d="M5 12h14M13 6l6 6-6 6" className="size-3.5" />
      </span>
    </>
  );
}

const TARJETA = "group flex h-full w-full items-start gap-4 rounded-[4px] border border-borde bg-panel p-5 text-left transition-[border-color,background-color,transform] duration-150 ease-[var(--ease-out)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-white/25 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[#181d28] active:scale-[.99] motion-reduce:active:scale-100 disabled:cursor-wait disabled:opacity-60";

export function EspacioCrear() {
  const { datos: media } = useSondeo<FilaMedia[]>("/api/media", 60_000, undefined, { recordar: true });
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const estudio = useEstudio();
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  async function abrir(h: Herramienta) {
    const e = h.escritorio!;
    setAbriendo(h.id);
    setAviso(null);
    try {
      await pedir(`/api/media/${e.app}/escritorio`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ accion: "abrir" }) });
      const nombre = NOMBRE_PROGRAMA[e.app];
      setAviso({ tipo: "ok", texto: e.donde ? `${nombre} se está abriendo en otra ventana. En su menú de la izquierda, elige «${e.donde}».` : `${nombre} se está abriendo en otra ventana.` });
    } catch (err) {
      setAviso({ tipo: "error", texto: `No se pudo abrir: ${(err as Error).message}` });
    } finally {
      setAbriendo(null);
    }
  }

  return (
    <div className="mb-10">
      {estudio.listo && <AvisoEstudio e={estudio.datos} />}
      <header className="space-y-3 border-b border-borde pb-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-[11px] uppercase tracking-[.18em] text-sky-300">Tu estudio para crear</p>
          <Link href="/videos" className="boton">Mis videos</Link>
        </div>
        <h1 className="text-balance text-4xl font-extrabold leading-[1.05] tracking-[-.02em] sm:text-5xl">
          ¿Qué vas a <span className="text-acento">crear</span> hoy?
        </h1>
        <p className="text-tenue">Empieza con una idea. Elige una herramienta y Geeper hace el resto.</p>
      </header>
      {aviso && (
        <p role={aviso.tipo === "error" ? "alert" : "status"}
          className={`mt-6 rounded-[4px] border px-3 py-2 text-sm ${aviso.tipo === "ok" ? "border-emerald-800 bg-emerald-950/50" : "border-red-800 bg-red-950/50"}`}>
          {aviso.texto}
        </p>
      )}
      {GRUPOS_HERRAMIENTAS.map((g, i) => (
        <section key={g.id} aria-labelledby={`herramientas-${g.id}`} className={`pt-8 ${i > 0 ? "mt-8 border-t border-borde" : ""}`}>
          <h2 id={`herramientas-${g.id}`} className="mb-4 font-mono text-[11px] uppercase tracking-[.18em] text-tenue">{g.titulo}</h2>
          <ul className="rejilla-tarjetas gap-3">
            {herramientasDe(g.id).map((h) => {
              const falta = faltaInstalar(h, media);
              return (
                <li key={h.id}>
                  {h.escritorio && !falta ? (
                    <button type="button" className={TARJETA} disabled={abriendo !== null} aria-busy={abriendo === h.id || undefined} onClick={() => void abrir(h)}>
                      <Contenido h={h} falta={falta} />
                    </button>
                  ) : (
                    <Link href={falta && h.escritorio ? "/media" : h.ruta!} className={TARJETA}>
                      <Contenido h={h} falta={falta} />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

"use client";
/**
 * Elegir una voz escuchándola: una lista con ▶ en cada una. Las rápidas preparan su muestra la primera vez (unos
 * segundos, con el procesador); las de estudio necesitan la tarjeta, así que sus muestras se crean sólo si se pide.
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import type { OpcionVoz } from "@/lib/audio-opciones";
import { archivo, pedir } from "./comun";
import { useMuestrasEstudio } from "./use-muestras-estudio";

export interface GrupoVoces { clave: "rapidas" | "estudio" | "tuyas"; idioma?: string; titulo: string; voces: OpcionVoz[] }

/**
 * Las voces agrupadas para el selector: en cada idioma, las de estudio y las rápidas; al final, las tuyas. Cada grupo
 * trae su `clave` (y el `idioma` de sus voces) y la pantalla pone el título en el idioma de la interfaz.
 */
export function gruposDeVoces(voces: OpcionVoz[]): { clave: "rapidas" | "estudio" | "tuyas"; idioma?: string; voces: OpcionVoz[] }[] {
  const grupos: { clave: "rapidas" | "estudio" | "tuyas"; idioma?: string; voces: OpcionVoz[] }[] = [];
  const poner = (clave: "rapidas" | "estudio" | "tuyas", lista: OpcionVoz[], idioma?: string) => lista.length && grupos.push({ clave, idioma, voces: lista });
  const idiomas = [...new Set(voces.map((v) => v.idioma))];
  for (const i of idiomas) {
    poner("estudio", voces.filter((v) => v.motor === "wan2gp" && v.idioma === i), i);
    poner("rapidas", voces.filter((v) => v.motor === "kokoro" && v.idioma === i), i);
  }
  poner("tuyas", voces.filter((v) => v.motor === "voxcpm"));
  return grupos;
}

/** Los grupos con su título en el idioma de la interfaz. */
export function useGruposDeVoces(voces: OpcionVoz[] = []): GrupoVoces[] {
  const t = useTranslations("voces.crearAudio");
  const nombreIdioma = (i: string) => (t.has(`idiomas.${i}` as "idiomas.es") ? t(`idiomas.${i}` as "idiomas.es") : i);
  return gruposDeVoces(voces).map((g) => ({
    ...g, titulo: g.clave === "tuyas" ? t("grupoTuyas") : t(g.clave === "rapidas" ? "grupoRapidas" : "grupoEstudio", { idioma: nombreIdioma(g.idioma ?? "") }),
  }));
}

/** Una sola voz suena a la vez: pedir otra (o la misma) calla la anterior. `latina`: las rápidas como en «Música y voz». */
export function useMuestras(latina = false) {
  const [activa, setActiva] = useState<{ id: string; suena: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const pedida = useRef<string | null>(null);

  function callar() {
    pedida.current = null;
    audio.current?.pause();
    audio.current = null;
    setActiva(null);
  }
  useEffect(() => () => { pedida.current = null; audio.current?.pause(); }, []);

  async function alternar(v: OpcionVoz) {
    const misma = pedida.current === v.id;
    callar();
    setError(null);
    if (misma) return;
    pedida.current = v.id;
    setActiva({ id: v.id, suena: false });
    try {
      const ruta = v.motor === "kokoro"
        ? (await pedir<{ ruta: string }>(`/api/voces/muestra?kokoro=${encodeURIComponent(v.id.slice("kokoro:".length))}${latina ? "&latina" : ""}`)).ruta
        : v.muestra;
      // Mientras se preparaba, se pidió otra o se cerró la lista.
      if (!ruta || pedida.current !== v.id) return;
      const a = new Audio(archivo(ruta));
      audio.current = a;
      a.onended = () => { if (audio.current === a) callar(); };
      await a.play();
      if (audio.current === a) setActiva({ id: v.id, suena: true });
    } catch (e) {
      if (pedida.current !== v.id) return;
      callar();
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  return { activa, error, alternar, callar };
}

type Muestras = ReturnType<typeof useMuestras>;

function BotonEscuchar({ voz, muestras, borde = false }: { voz: OpcionVoz; muestras: Muestras; borde?: boolean }) {
  const t = useTranslations("voces.selectorVoz");
  const estado = muestras.activa?.id !== voz.id ? "quieta" : muestras.activa.suena ? "suena" : "prepara";
  const sinMuestra = voz.motor !== "kokoro" && !voz.muestra;
  const texto = sinMuestra ? t("sinMuestra", { nombre: voz.nombre }) : t(estado === "quieta" ? "escuchar" : "parar", { nombre: voz.nombre });
  return (
    <button type="button" disabled={sinMuestra} aria-label={texto} title={texto} aria-busy={estado === "prepara"} onClick={() => void muestras.alternar(voz)}
      className={`grid size-10 shrink-0 place-items-center rounded-[10px] text-enlace hover:bg-[rgb(var(--tinta)/.1)] disabled:cursor-not-allowed disabled:text-tenue disabled:opacity-40 ${borde ? "border border-borde" : ""}`}>
      {estado === "prepara"
        ? <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-pulse" aria-hidden="true" />
        : <svg viewBox="0 0 24 24" className="size-4" fill="currentColor" aria-hidden="true"><path d={estado === "suena" ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4.5v15l12.5-7.5z"} /></svg>}
    </button>
  );
}

function CrearMuestras({ idioma, cuantas, alCrear }: { idioma: string; cuantas: number; alCrear: () => void }) {
  const t = useTranslations("voces.vocesEstudio");
  const { creando, etapa, error, crear } = useMuestrasEstudio(idioma, alCrear);
  return (
    <div className="space-y-1 px-2 pb-2 text-xs text-tenue">
      <button type="button" className="boton text-xs" disabled={creando} onClick={() => void crear()}>{creando ? t("creandoMuestras") : t("crearMuestras")}</button>
      <p role="status">{creando && etapa ? etapa : t("avisoMuestras", { n: cuantas })}</p>
      {error && <p role="alert" className="text-naranja">{error}</p>}
    </div>
  );
}

/** Las voces por grupos, cada una con su ▶: la lista del selector y la de la voz del avatar. */
export function ListaVoces({ grupos, elegida, elegir, muestras, alCrearMuestras }: {
  grupos: GrupoVoces[]; elegida?: string; elegir: (v: OpcionVoz) => void; muestras: Muestras; alCrearMuestras: () => void;
}) {
  return (
    <>
      {grupos.map((g) => {
        const faltan = g.clave === "estudio" ? g.voces.filter((v) => !v.muestra).length : 0;
        return (
          <section key={`${g.clave}:${g.idioma ?? ""}`} aria-label={g.titulo}>
            <h3 className="titulo-grupo px-2 pb-1 pt-3">{g.titulo}</h3>
            <ul>
              {g.voces.map((v) => (
                <li key={v.id} className="flex items-center gap-1">
                  <BotonEscuchar voz={v} muestras={muestras} />
                  <button type="button" data-voz aria-pressed={v.id === elegida} onClick={() => elegir(v)}
                    className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-[10px] px-2 text-left hover:bg-[rgb(var(--tinta)/.08)] aria-pressed:bg-[rgb(var(--tinta)/.08)]">
                    <span className="min-w-0 flex-1 truncate">{v.nombre} <span className="text-tenue">· {v.detalle}</span></span>
                    {v.id === elegida && <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-enlace" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 5 5 9-10" /></svg>}
                  </button>
                </li>
              ))}
            </ul>
            {faltan > 0 && g.idioma && <CrearMuestras idioma={g.idioma} cuantas={faltan} alCrear={alCrearMuestras} />}
          </section>
        );
      })}
    </>
  );
}

export function SelectorVoz({ grupos, elegida, elegir, etiqueta, alCrearMuestras }: {
  grupos: GrupoVoces[]; elegida?: OpcionVoz; elegir: (id: string) => void; etiqueta: string; alCrearMuestras: () => void;
}) {
  const [abierto, setAbierto] = useState(false);
  // Hacia donde haya más lugar, y con su propia barra si no cabe.
  const [lugar, setLugar] = useState({ arriba: false, alto: 400 });
  const muestras = useMuestras(true);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (!abierto) return;
    lista.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    const fuera = (e: PointerEvent) => { if (!caja.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("pointerdown", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);

  function alternar() {
    const r = caja.current?.getBoundingClientRect();
    if (r) {
      const abajo = window.innerHeight - r.bottom;
      const arriba = r.top > abajo;
      setLugar({ arriba, alto: Math.min(480, Math.max(200, (arriba ? r.top : abajo) - 16)) });
    }
    setAbierto((x) => !x);
  }

  /** Flechas: pasar de una voz a otra, como en un desplegable. */
  function mover(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const todas = [...(lista.current?.querySelectorAll<HTMLElement>("[data-voz]") ?? [])];
    const fila = (document.activeElement as HTMLElement | null)?.closest("li")?.querySelector<HTMLElement>("[data-voz]");
    const i = fila ? todas.indexOf(fila) : -1;
    e.preventDefault();
    todas[Math.min(todas.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
  }

  return (
    <div ref={caja} className="relative flex w-full items-center gap-2 sm:w-auto">
      <button ref={boton} type="button" aria-haspopup="dialog" aria-expanded={abierto} aria-controls={id} onClick={alternar}
        className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-[10px] border border-borde bg-panel px-3 text-left text-base sm:w-72 sm:flex-none sm:text-sm">
        <span className="sr-only">{etiqueta}: </span>
        <span className="min-w-0 flex-1 truncate">{elegida ? `${elegida.nombre} · ${elegida.detalle}` : "…"}</span>
        <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-tenue" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {elegida && <BotonEscuchar voz={elegida} muestras={muestras} borde />}
      {abierto && (
        <div ref={lista} id={id} role="dialog" aria-label={etiqueta} onKeyDown={mover} style={{ maxHeight: lugar.alto }}
          className={`aviso-entra absolute left-0 z-40 w-full overflow-y-auto overscroll-contain rounded-xl border border-borde bg-panel p-1 text-sm shadow-2xl sm:w-96 ${lugar.arriba ? "bottom-full mb-1" : "top-full mt-1"}`}>
          {muestras.error && <p role="alert" className="px-2 py-1.5 text-xs text-naranja">{muestras.error}</p>}
          <ListaVoces grupos={grupos} elegida={elegida?.id} muestras={muestras} alCrearMuestras={alCrearMuestras}
            elegir={(v) => { elegir(v.id); setAbierto(false); boton.current?.focus(); }} />
        </div>
      )}
      {!abierto && muestras.error && <p role="alert" className="absolute left-0 top-full text-xs text-naranja">{muestras.error}</p>}
    </div>
  );
}

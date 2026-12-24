"use client";
/** «⋯»: lo que se usa poco (renombrar, duplicar, borrar) no ocupa la fila. Se cierra al tocar afuera o con Escape. */
import { useEffect, useId, useRef, useState } from "react";

export interface OpcionMenu { texto: string; alPulsar: () => void; peligro?: boolean; desactivada?: boolean }

export function MenuOpciones({ etiqueta, opciones }: { etiqueta: string; opciones: OpcionMenu[] }) {
  const [abierto, setAbierto] = useState(false);
  // Hacia donde haya más lugar en la pantalla.
  const [arriba, setArriba] = useState(true);
  const caja = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: PointerEvent) => { if (!caja.current?.contains(ev.target as Node)) setAbierto(false); };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") setAbierto(false); };
    window.addEventListener("pointerdown", fuera);
    window.addEventListener("keydown", tecla);
    return () => { window.removeEventListener("pointerdown", fuera); window.removeEventListener("keydown", tecla); };
  }, [abierto]);
  function alternar() {
    const r = caja.current?.getBoundingClientRect();
    if (r) setArriba(r.top > window.innerHeight - r.bottom);
    setAbierto((x) => !x);
  }
  return (
    <div ref={caja} className="relative shrink-0">
      <button type="button" className="grid size-9 place-items-center rounded-[var(--radius-control)] text-tenue hover:bg-[rgb(var(--tinta)/.1)] hover:text-texto" aria-label={etiqueta}
        aria-haspopup="menu" aria-expanded={abierto} aria-controls={id} onClick={alternar}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
      </button>
      {abierto && (
        <div id={id} role="menu" className={`aviso-entra absolute right-0 z-40 w-52 overflow-hidden rounded-xl border border-borde bg-panel p-1 text-sm shadow-2xl ${arriba ? "bottom-full mb-1 origin-bottom-right" : "top-full mt-1 origin-top-right"}`}>
          {opciones.map((o) => (
            <button key={o.texto} type="button" role="menuitem" disabled={o.desactivada}
              className={`block w-full rounded-lg px-3 py-2 text-left hover:bg-[rgb(var(--tinta)/.1)] disabled:opacity-45 ${o.peligro ? "text-[#ff6961]" : ""}`}
              onClick={() => { setAbierto(false); o.alPulsar(); }}>{o.texto}</button>
          ))}
        </div>
      )}
    </div>
  );
}

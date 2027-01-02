"use client";
/** «⋯»: lo que se usa poco (renombrar, duplicar, borrar) no ocupa la fila. Se cierra al tocar afuera o con Escape. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

export interface OpcionMenu { texto: string; alPulsar: () => void; peligro?: boolean; desactivada?: boolean }

export function MenuOpciones({ etiqueta, opciones }: { etiqueta: string; opciones: OpcionMenu[] }) {
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  useLayoutEffect(() => {
    const m = menu.current;
    const r = caja.current?.getBoundingClientRect();
    if (!abierto || !m || !r) return;
    // Por encima de todo (como un diálogo): ni la tarjeta ni la página lo recortan.
    m.showPopover?.();
    const ancho = document.documentElement.clientWidth;
    const arriba = r.top > window.innerHeight - r.bottom;
    Object.assign(m.style, {
      left: `${Math.max(8, Math.min(r.right, ancho - 8) - m.offsetWidth)}px`,
      top: arriba ? "auto" : `${r.bottom + 4}px`, bottom: arriba ? `${window.innerHeight - r.top + 4}px` : "auto",
      transformOrigin: arriba ? "bottom right" : "top right",
    });
  }, [abierto]);
  useEffect(() => {
    if (!abierto) return;
    // Está fijo en la pantalla: si la página se mueve, quedaría lejos de su botón.
    const cerrar = () => setAbierto(false);
    const fuera = (ev: PointerEvent) => { if (!caja.current?.contains(ev.target as Node)) setAbierto(false); };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === "Escape") setAbierto(false); };
    window.addEventListener("pointerdown", fuera);
    window.addEventListener("keydown", tecla);
    window.addEventListener("scroll", cerrar, true);
    window.addEventListener("resize", cerrar);
    return () => { window.removeEventListener("pointerdown", fuera); window.removeEventListener("keydown", tecla); window.removeEventListener("scroll", cerrar, true); window.removeEventListener("resize", cerrar); };
  }, [abierto]);
  return (
    <div ref={caja} className="relative shrink-0">
      <button type="button" className="grid size-9 place-items-center rounded-[var(--radius-control)] text-tenue hover:bg-[rgb(var(--tinta)/.1)] hover:text-texto" aria-label={etiqueta}
        aria-haspopup="menu" aria-expanded={abierto} aria-controls={id} onClick={() => setAbierto((x) => !x)}>
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01" /></svg>
      </button>
      {abierto && (
        <div ref={menu} id={id} role="menu" popover="manual" className="aviso-entra fixed inset-auto m-0 w-52 overflow-hidden rounded-xl border border-borde bg-panel p-1 text-sm text-texto shadow-2xl">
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

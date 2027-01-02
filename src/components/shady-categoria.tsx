"use client";
import { useId, useState, type ReactNode } from "react";

/** La pista se superpone a la lista para que las filas no salten al recorrerlas. */
export function ConPista({ texto, children, categoria = false }: { texto: string; children: ReactNode; categoria?: boolean }) {
  const id = useId();
  const [visible, mostrar] = useState(false);
  const Tag = categoria ? "summary" : "button";
  return <Tag type={categoria ? undefined : "button"} aria-describedby={id}
    className="relative flex min-h-11 w-full min-w-0 flex-1 cursor-pointer list-none items-center gap-2 text-left hover:text-cyan-300 [&::-webkit-details-marker]:hidden"
    onPointerEnter={e => { if (e.pointerType === "mouse") mostrar(true); }}
    onPointerLeave={() => mostrar(false)}
    onFocus={e => { if (e.currentTarget.matches(":focus-visible")) mostrar(true); }}
    onBlur={() => mostrar(false)}
    onClick={e => { if (e.detail !== 0 && !window.matchMedia("(hover: hover)").matches) mostrar(v => !v); }}
    onKeyDown={e => { if (e.key === "Escape") mostrar(false); }}>
    {children}
    <span id={id} role="tooltip" hidden={!visible}
      className="pointer-events-none absolute bottom-full left-0 z-30 w-max max-w-full rounded-lg border border-borde bg-zinc-900 px-3 py-2 text-xs font-normal text-white shadow-lg">{texto}</span>
  </Tag>;
}

export function CategoriaPlugin({ titulo, pista, cantidad, abierta, children }: {
  titulo: string; pista: string; cantidad: number; abierta: boolean; children: ReactNode;
}) {
  return <details open={abierta} className="group">
    <ConPista categoria texto={pista}>
      <span aria-hidden className="text-tenue transition-transform duration-150 group-open:rotate-90">›</span>
      <span className="text-sm font-medium">{titulo}</span>
      <span className="text-xs text-tenue">· {cantidad}</span>
    </ConPista>
    {children}
  </details>;
}

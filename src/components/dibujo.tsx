"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Un dibujo de línea en 3D que responde al cursor (Hairline, MIT). Sólo acompaña a un texto: los lectores de
 * pantalla lo saltan. Se carga aparte y su lugar está reservado, así nada salta. Colores en globals.css.
 */
export type NombreDibujo = keyof typeof import("@lucasmarkes/hairline");

export function Dibujo({ nombre, className = "" }: { nombre: NombreDibujo; className?: string }) {
  const caja = useRef<HTMLDivElement>(null);
  const [listo, setListo] = useState(false);
  useEffect(() => {
    let figura: { destroy(): void } | undefined;
    let vivo = true;
    void import("@lucasmarkes/hairline").then((h) => {
      if (!vivo || !caja.current) return;
      // Con el dedo no hay cursor que lo despierte: se mueve solo.
      figura = h[nombre](caja.current, { play: matchMedia("(hover: none)").matches });
      setListo(true);
    }).catch(() => { /* Es un adorno: sin él la pantalla dice lo mismo. */ });
    return () => {
      vivo = false;
      figura?.destroy();
    };
  }, [nombre]);
  return (
    <div aria-hidden className={className}>
      {/* tabIndex propio: ninguna figura entra en el recorrido del teclado. */}
      <div ref={caja} tabIndex={-1} className={`dibujo transition-opacity duration-200 ease-out ${listo ? "" : "opacity-0"}`} />
    </div>
  );
}

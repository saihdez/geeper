"use client";
/** Pintar sobre una foto la parte que cambia. Entrega una máscara en blanco y negro (acciones «Quita esto» y «Cambia esto»). */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

interface Trazo { grosor: number; puntos: [number, number][] }
const LADO_MASCARA = 1024;
const PASO = 0.02;

/** Los trazos van de 0 a 1 sobre la foto; el grosor, sobre su lado más largo. */
function pintar(c: CanvasRenderingContext2D, trazos: Trazo[], color: string) {
  const { width: w, height: h } = c.canvas;
  c.strokeStyle = c.fillStyle = color;
  c.lineCap = c.lineJoin = "round";
  for (const { grosor, puntos } of trazos) {
    const g = grosor * Math.max(w, h);
    const [x, y] = puntos[0]!;
    c.beginPath();
    c.arc(x * w, y * h, g / 2, 0, Math.PI * 2);
    c.fill();
    c.lineWidth = g;
    c.beginPath();
    c.moveTo(x * w, y * h);
    for (const [px, py] of puntos.slice(1)) c.lineTo(px * w, py * h);
    c.stroke();
  }
}

export function PincelZona({ url, alt, alCambiar, children }: { url: string; alt: string; alCambiar: (mascara: (() => Promise<Blob>) | null) => void; children?: React.ReactNode }) {
  const t = useTranslations("acciones.pincel");
  const lienzo = useRef<HTMLCanvasElement>(null);
  const [medidas, setMedidas] = useState<[number, number] | null>(null);
  const [trazos, setTrazos] = useState<Trazo[]>([]);
  const [grosor, setGrosor] = useState(0.06);
  const [cursor, setCursor] = useState<[number, number] | null>(null);
  const pintando = useRef(false);

  useEffect(() => {
    const c = lienzo.current?.getContext("2d");
    if (!c || !medidas) return;
    c.clearRect(0, 0, c.canvas.width, c.canvas.height);
    pintar(c, trazos, "#ff375f");
    if (cursor) pintar(c, [{ grosor: 0.02, puntos: [cursor] }], "#ffffff");
  }, [trazos, medidas, cursor]);

  const avisar = useCallback((lista: Trazo[]) => {
    setTrazos(lista);
    if (!lista.length || !medidas) return alCambiar(null);
    alCambiar(() => new Promise((bien, mal) => {
      const f = LADO_MASCARA / Math.max(...medidas);
      const c = Object.assign(document.createElement("canvas"), { width: Math.round(medidas[0] * f), height: Math.round(medidas[1] * f) });
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, c.width, c.height);
      pintar(ctx, lista, "#fff");
      c.toBlob((b) => (b ? bien(b) : mal(new Error("canvas"))), "image/png");
    }));
  }, [alCambiar, medidas]);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
  };
  const seguir = (p: [number, number]) => {
    const ultimo = trazos.at(-1)!;
    avisar([...trazos.slice(0, -1), { ...ultimo, puntos: [...ultimo.puntos, p] }]);
  };
  function tecla(e: React.KeyboardEvent) {
    const mueve = { ArrowLeft: [-PASO, 0], ArrowRight: [PASO, 0], ArrowUp: [0, -PASO], ArrowDown: [0, PASO] }[e.key];
    if (!mueve && e.key !== " ") return;
    e.preventDefault();
    const [x, y] = cursor ?? [0.5, 0.5];
    if (mueve) setCursor([Math.min(1, Math.max(0, x + mueve[0]!)), Math.min(1, Math.max(0, y + mueve[1]!))]);
    else avisar([...trazos, { grosor, puntos: [[x, y]] }]);
  }

  return (
    <div className="space-y-2">
      <p className="text-sm">{t("ayuda")}</p>
      <div className="relative mx-auto w-fit overflow-hidden rounded-[10px] border border-borde">
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
        <img src={url} alt={alt} draggable={false} className="block max-h-[46dvh] w-auto max-w-full select-none" onLoad={(e) => setMedidas([e.currentTarget.naturalWidth, e.currentTarget.naturalHeight])} />
        {medidas && (
          <canvas ref={lienzo} width={Math.round((medidas[0] * 800) / Math.max(...medidas))} height={Math.round((medidas[1] * 800) / Math.max(...medidas))}
            tabIndex={0} role="application" aria-label={t("lienzo")} aria-describedby="pincel-teclado"
            className="absolute inset-0 size-full cursor-crosshair touch-none opacity-60 focus-visible:outline-2 focus-visible:outline-sky-400"
            onKeyDown={tecla} onFocus={(e) => e.currentTarget.matches(":focus-visible") && setCursor((c) => c ?? [0.5, 0.5])} onBlur={() => setCursor(null)}
            onPointerDown={(e) => {
              if (e.button) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              pintando.current = true;
              setCursor(null);
              avisar([...trazos, { grosor, puntos: [punto(e)] }]);
            }}
            onPointerMove={(e) => { if (pintando.current) seguir(punto(e)); }}
            onPointerUp={() => { pintando.current = false; }} onPointerCancel={() => { pintando.current = false; }} />
        )}
      </div>
      <p id="pincel-teclado" className="sr-only">{t("teclado")}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm [&_.boton]:px-2.5! [&_.boton]:py-1.5!">
        <label className="flex w-full items-center gap-2">{t("tamano")}
          <input type="range" min={0.02} max={0.2} step={0.01} value={grosor} onChange={(e) => setGrosor(Number(e.target.value))} className="min-w-20 flex-1" />
        </label>
        <button type="button" className="boton" disabled={!trazos.length} onClick={() => avisar(trazos.slice(0, -1))}>{t("deshacer")}</button>
        <button type="button" className="boton" disabled={!trazos.length} onClick={() => avisar([])}>{t("limpiar")}</button>
        {children}
      </div>
    </div>
  );
}

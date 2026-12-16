"use client";
/**
 * «Ángulos»: la misma foto vista desde otro lado. Se elige la foto, se mueve la cámara alrededor (vista desde
 * arriba), se sube o se baja y se acerca; Qwen Edit la rehace desde ahí (por la tarjeta, en su turno).
 */
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Aviso } from "./comun";
import { AvisoModelos, CabeceraEstudio, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio, type ImagenBiblioteca } from "./estudio-comun";

const PASO = 15;
const ALTURAS = [-30, -15, 0, 15, 30, 45, 60] as const;
// El nombre de cada opción es «media.angulos.cerca.<id>» y «media.angulos.atajos.<id>».
const CERCA = [
  { valor: 0, id: "como" },
  { valor: 5, id: "medio" },
  { valor: 10, id: "primer" },
] as const;
const ATAJOS: { id: "ladoDerecha" | "ladoIzquierda" | "tresCuartos" | "atras" | "arriba" | "abajo" | "primerPlano"; giro: number; altura: number; cerca: 0 | 5 | 10 }[] = [
  { id: "ladoDerecha", giro: 90, altura: 0, cerca: 0 },
  { id: "ladoIzquierda", giro: -90, altura: 0, cerca: 0 },
  { id: "tresCuartos", giro: 45, altura: 0, cerca: 0 },
  { id: "atras", giro: 180, altura: 0, cerca: 0 },
  { id: "arriba", giro: 0, altura: 45, cerca: 0 },
  { id: "abajo", giro: 0, altura: -30, cerca: 0 },
  { id: "primerPlano", giro: 0, altura: 0, cerca: 10 },
];

/** El traductor de «media.angulos.descripcion» (en las pruebas, uno creado con los mensajes). */
export type TraductorAngulo = ReturnType<typeof useTranslations<"media.angulos.descripcion">>;

/** Lo que va a pasar, en palabras (función pura que habla con el traductor que se le pase). */
export function describirAngulo(giro: number, altura: number, cerca: number, t: TraductorAngulo): string {
  const partes: string[] = [];
  if (Math.abs(giro) === 180) partes.push(t("atras"));
  else if (giro) partes.push(t("gira", { n: Math.abs(giro), lado: giro > 0 ? "derecha" : "izquierda" }));
  if (altura > 0) partes.push(t("arriba", { nivel: altura >= 45 ? "alto" : "normal" }));
  if (altura < 0) partes.push(t("abajo"));
  if (cerca >= 10) partes.push(t("primerPlano"));
  else if (cerca >= 5) partes.push(t("mascerca"));
  if (!partes.length) return t("mueve");
  const texto = partes.join(", ");
  return `${texto[0]!.toUpperCase()}${texto.slice(1)}.`;
}

/** El giro (de -180 a 180, de 15 en 15) según dónde se tocó el círculo; abajo es de frente. */
export function giroDesdePunto(dx: number, dy: number): number {
  const grados = (Math.atan2(dx, dy) * 180) / Math.PI;
  const g = Math.round(grados / PASO) * PASO;
  return g === -180 ? 180 : g;
}

function Dial({ giro, cambiar }: { giro: number; cambiar: (g: number) => void }) {
  const t = useTranslations("media.angulos");
  const svg = useRef<SVGSVGElement>(null);
  const r = 78;
  const rad = (giro * Math.PI) / 180;
  const cx = 100 + r * Math.sin(rad);
  const cy = 100 + r * Math.cos(rad);
  const mover = (e: React.PointerEvent) => {
    const caja = svg.current!.getBoundingClientRect();
    cambiar(giroDesdePunto(e.clientX - (caja.left + caja.width / 2), e.clientY - (caja.top + caja.height / 2)));
  };
  return (
    <svg ref={svg} viewBox="0 0 200 200" className="size-56 touch-none select-none" role="slider" tabIndex={0}
      aria-label={t("giroAlrededor")} aria-valuemin={-180} aria-valuemax={180} aria-valuenow={giro} aria-valuetext={giro ? t("gradosA", { n: Math.abs(giro), lado: giro > 0 ? "derecha" : "izquierda" }) : t("deFrente")}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); mover(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) mover(e); }}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); cambiar(giro >= 180 ? -180 + PASO : giro + PASO); }
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); cambiar(giro <= -180 + PASO ? 180 : giro - PASO); }
        if (e.key === "Home") { e.preventDefault(); cambiar(0); }
      }}>
      <circle cx="100" cy="100" r={r} fill="none" stroke="#262c3a" strokeWidth="1.5" strokeDasharray="3 5" />
      <text x="100" y="196" textAnchor="middle" className="fill-[#8b93a7] text-[10px]">{t("frente")}</text>
      <text x="100" y="12" textAnchor="middle" className="fill-[#8b93a7] text-[10px]">{t("atrasEtiqueta")}</text>
      <circle cx="100" cy="100" r="16" fill="#1b202b" stroke="#7dd3fc" strokeWidth="1.5" />
      <path d="M100 92a4 4 0 1 1 0 8 4 4 0 0 1 0-8M93 110a7 6 0 0 1 14 0" fill="none" stroke="#7dd3fc" strokeWidth="1.5" />
      <line x1={cx} y1={cy} x2="100" y2="100" stroke="#a3e635" strokeWidth="1" strokeDasharray="2 3" />
      <g transform={`translate(${cx} ${cy}) rotate(${-giro + 180})`}>
        <rect x="-11" y="-8" width="22" height="16" rx="3" fill="#a3e635" />
        <path d="M-4 -8 L0 -14 L4 -8z" fill="#a3e635" />
      </g>
    </svg>
  );
}

export function Angulos() {
  const t = useTranslations("media.angulos");
  const td = useTranslations("media.angulos.descripcion");
  const { datos, error, recargar } = useEstudio("angulos");
  const [imagen, setImagen] = useState<ImagenBiblioteca | null>(null);
  const [giro, setGiro] = useState(45);
  const [altura, setAltura] = useState(0);
  const [cerca, setCerca] = useState<0 | 5 | 10>(0);
  const [detalle, setDetalle] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const sinModelo = datos?.listo.wan2gp === false;
  const quieto = !giro && !altura && !cerca;

  async function crear() {
    if (!imagen) return;
    setEnviando(true);
    setAviso(null);
    try {
      await pedirEstudio({ herramienta: "angulos", imagen: imagen.token, giro, altura, cerca, detalle });
      setAviso({ tipo: "ok", texto: t("listoPedido") });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="space-y-8">
      <CabeceraEstudio titulo={t("titulo")} insignia={t("insignia")} texto={t("texto")} />
      <div className="space-y-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
        {!imagen ? (
          <ElegirImagen titulo={t("eligeFoto")} alElegir={setImagen} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="space-y-3">
              <div className="overflow-hidden rounded-[10px] border border-borde bg-fondo">
                {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
                <img src={urlImagen(imagen.token)} alt={imagen.nombre} className="mx-auto max-h-96 w-auto object-contain" />
              </div>
              <button type="button" className="boton" onClick={() => setImagen(null)}>{t("elegirOtra")}</button>
            </div>
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-5">
                <Dial giro={giro} cambiar={setGiro} />
                <div className="min-w-[13rem] flex-1 space-y-2">
                  <p className="text-sm font-medium">{t("arrastra")}</p>
                  <p className="text-sm text-tenue">{t("vistaArriba")}</p>
                  <p className="font-mono text-xs text-[#a3e635]">{giro ? t("giroValor", { n: Math.abs(giro), lado: giro > 0 ? "derecha" : "izquierda" }) : t("deFrenteCap")}</p>
                </div>
              </div>
              <label className="block">
                <span className="etiqueta">{t("altura", { nivel: altura === 0 ? "ojos" : altura > 0 ? "arriba" : "abajo", n: Math.abs(altura) })}</span>
                <input type="range" min={0} max={ALTURAS.length - 1} step={1} value={ALTURAS.indexOf(altura as (typeof ALTURAS)[number])}
                  onChange={(e) => setAltura(ALTURAS[Number(e.target.value)]!)} className="w-full accent-[#a3e635]" aria-valuetext={t("gradosAltura", { n: altura })} />
                <span className="flex justify-between text-[11px] text-tenue"><span>{t("desdeAbajo")}</span><span>{t("aLaAltura")}</span><span>{t("desdeArriba")}</span></span>
              </label>
              <div className="space-y-2">
                <p className="etiqueta">{t("queTanCerca")}</p>
                <div className="flex flex-wrap gap-2">
                  {CERCA.map((c) => <button key={c.valor} type="button" className="opcion" aria-pressed={cerca === c.valor} onClick={() => setCerca(c.valor)}>{t(`cerca.${c.id}`)}</button>)}
                </div>
              </div>
              <div className="space-y-2">
                <p className="etiqueta">{t("atajos.titulo")}</p>
                <div className="flex flex-wrap gap-2">
                  {ATAJOS.map((a) => (
                    <button key={a.id} type="button" className="rounded-[10px] border border-borde px-2.5 py-1 text-xs text-tenue hover:border-white/30 hover:text-white"
                      onClick={() => { setGiro(a.giro); setAltura(a.altura); setCerca(a.cerca); }}>{t(`atajos.${a.id}`)}</button>
                  ))}
                </div>
              </div>
              <label className="block">
                <span className="etiqueta">{t("algoMas")}</span>
                <input className="campo" value={detalle} maxLength={400} onChange={(e) => setDetalle(e.target.value)} placeholder={t("ejemplo")} />
              </label>
              <div className="flex flex-wrap items-center gap-3 border-t border-borde pt-4">
                <p className="min-w-0 flex-1 text-sm">{describirAngulo(giro, altura, cerca, td)}</p>
                <button type="button" className="boton boton-primario" disabled={enviando || quieto || sinModelo} onClick={() => void crear()}>
                  {enviando ? t("pidiendo") : t("crear")}
                </button>
              </div>
              <p className="text-xs text-tenue">{t("usaTarjeta")}</p>
            </div>
          </div>
        )}
        <AvisoModelos listo={datos?.listo} cual="retoque" />
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={datos?.trabajos ?? []} recargar={recargar} vacio={t("vacio")}
        acciones={(token) => (
          <button type="button" className="text-acento underline" onClick={() => { setImagen({ token, nombre: t("anguloNuevo"), ancho: null, alto: null, creado: "", origen: "generado", motor: null }); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
            {t("seguirDesdeEsta")}
          </button>
        )} />
    </section>
  );
}

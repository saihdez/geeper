"use client";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AJUSTES_EQ, BANDAS, lineaActual, minutos, TOPE_BANDA, type AjusteEq, type Cancion, type Letra } from "@/lib/musica";
import { Cargando, pedir } from "./comun";
import { BotonFavorita, IconoMusica, Portada, useSubtitulo, useTono } from "./musica-piezas";
import { aleatorio, alternar, cancionActual, cargarMusica, cerrarReproductor, ecualizar, iniciarReproductor, irA, pasar, quitar, repetir, saltarA, silenciar, urlCancion, useReproductor, useTiempo, verCompleta, volumen, volver } from "./reproductor";

const color = (tono: number) => ({ "--tono": tono }) as React.CSSProperties;
/** Cuánto del deslizador va pintado. */
const lleno = (v: number, max: number) => ({ "--lleno": `${max > 0 ? Math.min(100, (v / max) * 100) : 0}%` }) as React.CSSProperties;

function Avance() {
  const t = useTranslations("musica");
  const { t: ahora, total } = useTiempo();
  // Mientras se arrastra manda el dedo; la canción salta al soltar.
  const [mano, setMano] = useState<number | null>(null);
  const v = mano ?? Math.min(ahora, total);
  const soltar = () => { if (mano !== null) irA(mano); setMano(null); };
  return (
    <div className="flex w-full items-center gap-2 text-xs tabular-nums text-tenue">
      <span className="w-10 text-right">{minutos(v)}</span>
      <input type="range" className="linea-musica min-w-0 flex-1" min={0} max={Math.max(1, Math.floor(total))} step={1} value={Math.floor(v)} aria-label={t("avance")} aria-valuetext={t("avanceDe", { va: minutos(v), total: minutos(total) })}
        style={lleno(v, total)} onChange={(e) => setMano(Number(e.target.value))} onPointerUp={soltar} onKeyUp={soltar} onBlur={soltar} />
      <span className="w-10">{minutos(total)}</span>
    </div>
  );
}

function Botones({ grandes = false }: { grandes?: boolean }) {
  const t = useTranslations("musica");
  const { cola, sonando } = useReproductor();
  const lado = grandes ? "grande-musica" : "";
  const modo = (si: boolean) => `boton-redondo ${lado} ${si ? "modo-musica" : ""}`;
  return (
    <div className={`flex items-center justify-center ${grandes ? "gap-3" : "gap-1.5"}`}>
      <button type="button" className={`${modo(cola.aleatorio)} ${grandes ? "" : "solo-ancho"}`} aria-pressed={cola.aleatorio} aria-label={t("aleatorio")} title={t("aleatorio")} onClick={aleatorio}><IconoMusica que="aleatorio" /></button>
      <button type="button" className={`boton-redondo ${lado} ${grandes ? "" : "solo-ancho"}`} aria-label={t("anterior")} title={t("anterior")} onClick={volver}><IconoMusica que="anterior" /></button>
      <button type="button" className={`tocar-musica ${grandes ? "size-16" : "size-10"}`} aria-label={t(sonando ? "pausar" : "reproducir")} onClick={alternar}><IconoMusica que={sonando ? "pausa" : "tocar"} className={grandes ? "size-8" : "size-5"} /></button>
      <button type="button" className={`boton-redondo ${lado}`} aria-label={t("siguiente")} title={t("siguiente")} onClick={() => pasar()}><IconoMusica que="siguiente" /></button>
      <button type="button" className={`${modo(cola.repetir !== "no")} ${grandes ? "" : "solo-ancho"}`} aria-label={t(`repetir.${cola.repetir}`)} title={t(`repetir.${cola.repetir}`)} onClick={repetir}><IconoMusica que={cola.repetir === "una" ? "repetirUna" : "repetir"} /></button>
    </div>
  );
}

function Volumen({ className = "" }: { className?: string }) {
  const t = useTranslations("musica");
  const { volumen: v, mudo } = useReproductor();
  const real = mudo ? 0 : v;
  return (
    <div className={`flex items-center gap-1 ${className}`}>
      <button type="button" className="boton-redondo" aria-pressed={mudo} aria-label={t("silenciar")} title={t("silenciar")} onClick={silenciar}><IconoMusica que={real === 0 ? "mudo" : "volumen"} /></button>
      <input type="range" className="linea-musica min-w-0 flex-1" min={0} max={1} step={0.02} value={real} aria-label={t("volumen")} style={lleno(real, 1)} onChange={(e) => volumen(Number(e.target.value))} />
    </div>
  );
}

function LetraCancion({ c }: { c: Cancion }) {
  const t = useTranslations("musica");
  const { t: ahora } = useTiempo();
  const [r, setR] = useState<{ id: string; letra: Letra | null } | null>(null);
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let vivo = true;
    if (c.origen !== "pc") return;
    pedir<{ letra: Letra | null }>(urlCancion(c.id, "letra")).catch(() => ({ letra: null })).then(({ letra }) => vivo && setR({ id: c.id, letra }));
    return () => { vivo = false; };
  }, [c.id, c.origen]);
  const letra = r?.id === c.id ? r.letra : null;
  const i = letra ? lineaActual(letra, ahora) : -1;
  useEffect(() => {
    const caja = lista.current;
    const l = i >= 0 ? (caja?.children[i] as HTMLElement | undefined) : undefined;
    const quieto = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (caja && l) caja.scrollTo({ top: l.offsetTop - caja.clientHeight / 3, behavior: quieto ? "auto" : "smooth" });
  }, [i]);
  if (c.origen === "pc" && r?.id !== c.id) return <Cargando />;
  if (!letra) return <p className="max-w-md text-sm text-tenue">{t(c.origen === "pc" ? "sinLetra" : "sinLetraPropia")}</p>;
  return (
    <div ref={lista} className="letra-musica relative h-full overflow-y-auto pb-[30vh]" tabIndex={0} role="group" aria-label={t("vistas.letra")}>
      {letra.lineas.map((l, n) => (letra.conTiempo
        ? <button key={n} type="button" aria-current={n === i ? "true" : undefined} onClick={() => irA(l.t)}>{l.texto || "♪"}</button>
        : <p key={n}>{l.texto || "\u00a0"}</p>))}
    </div>
  );
}

function ColaCanciones() {
  const t = useTranslations("musica");
  const { cola, canciones } = useReproductor();
  const subtitulo = useSubtitulo();
  const siguen = cola.ids.slice(cola.indice + 1, cola.indice + 101);
  if (!siguen.length) return <p className="text-sm text-tenue">{t("colaVacia")}</p>;
  return (
    <ul className="h-full space-y-0.5 overflow-y-auto" aria-label={t("vistas.cola")}>
      {siguen.map((id) => {
        const c = canciones[id];
        return c && (
          <li key={id} className="fila-musica">
            <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => saltarA(id)}>
              <Portada c={c} className="size-10 rounded-md" />
              <span className="min-w-0"><span className="block truncate text-sm font-medium">{c.titulo}</span><span className="block truncate text-xs text-tenue">{subtitulo(c)}</span></span>
            </button>
            <button type="button" className="boton-redondo" aria-label={t("quitarDeCola", { titulo: c.titulo })} onClick={() => quitar(id)}><IconoMusica que="cerrar" className="size-4" /></button>
          </li>
        );
      })}
    </ul>
  );
}

const AJUSTES = Object.keys(AJUSTES_EQ) as AjusteEq[];
function Ecualizador() {
  const t = useTranslations("musica");
  const { eq } = useReproductor();
  const g = eq.activo ? eq.ganancias : AJUSTES_EQ.normal;
  const elegido = AJUSTES.find((a) => AJUSTES_EQ[a].every((x, i) => x === g[i]));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("vistas.sonido")}>
        {AJUSTES.map((a) => <button key={a} type="button" className="ficha-musica" aria-pressed={elegido === a} onClick={() => ecualizar(AJUSTES_EQ[a], a !== "normal")}>{t(`ajustes.${a}`)}</button>)}
      </div>
      <div className="space-y-3">
        {BANDAS.map((hz, i) => (
          <label key={hz} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 text-sm">
            <span>{t(`bandas.b${i as 0}`)}</span>
            <input type="range" className="linea-musica" min={-TOPE_BANDA} max={TOPE_BANDA} step={1} value={g[i]} style={lleno(g[i]! + TOPE_BANDA, TOPE_BANDA * 2)}
              onChange={(e) => ecualizar(g.map((x, n) => (n === i ? Number(e.target.value) : x)))} />
            <span className="text-right text-xs tabular-nums text-tenue">{g[i]! > 0 ? `+${g[i]}` : g[i]}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-tenue">{t("sonidoAyuda")}</p>
    </div>
  );
}

const VISTAS = ["letra", "cola", "sonido"] as const;
function Completa({ c, tono }: { c: Cancion; tono: number }) {
  const t = useTranslations("musica");
  const { completa } = useReproductor();
  const subtitulo = useSubtitulo();
  const ref = useRef<HTMLDialogElement>(null);
  const abierta = completa !== "cerrada";
  useEffect(() => {
    const d = ref.current;
    if (abierta && !d?.open) d?.showModal();
    if (!abierta && d?.open) d.close();
  }, [abierta]);
  return (
    <dialog ref={ref} className="musica-completa" style={color(tono)} aria-label={t("pantallaCompleta")} onClose={() => verCompleta("cerrada")}>
      {abierta && (
        <div className="mx-auto flex min-h-full max-w-6xl flex-col gap-6 p-4 sm:p-8 lg:h-full">
          <div className="flex items-center justify-between gap-2">
            <button type="button" className="boton-redondo grande-musica" aria-label={t("achicar")} title={t("achicar")} onClick={() => verCompleta("cerrada")}><IconoMusica que="bajar" /></button>
            <button type="button" className="boton" onClick={cerrarReproductor}>{t("cerrarReproductor")}</button>
          </div>
          <div className="grid flex-1 gap-8 lg:min-h-0 lg:grid-cols-2 lg:items-center lg:gap-14">
            <div className="mx-auto w-full max-w-md space-y-5">
              <Portada c={c} className="mx-auto aspect-square w-full max-w-[min(100%,46vh)] rounded-2xl shadow-2xl" />
              <div className="flex items-center gap-3">
                <div className="min-w-0 flex-1"><p className="line-clamp-2 text-2xl font-bold tracking-tight">{c.titulo}</p><p className="truncate text-tenue">{subtitulo(c)}</p></div>
                <BotonFavorita c={c} className="grande-musica" />
              </div>
              <Avance />
              <Botones grandes />
              <Volumen className="mx-auto max-w-56" />
            </div>
            <div className="flex min-h-80 flex-col gap-4 lg:h-full lg:min-h-0 lg:py-4">
              <div role="tablist" aria-label={t("queVer")} className="segmentado self-start">
                {VISTAS.map((v) => <button key={v} type="button" role="tab" aria-selected={completa === v} className="segmento" onClick={() => verCompleta(v)}>{t(`vistas.${v}`)}</button>)}
              </div>
              <div className="min-h-0 flex-1 max-lg:h-96 max-lg:flex-none" role="tabpanel">
                {completa === "letra" ? <LetraCancion c={c} /> : completa === "cola" ? <ColaCanciones /> : <Ecualizador />}
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}

/** El reproductor de abajo: aparece con la primera canción y acompaña en todas las pantallas. */
export function BarraMusica() {
  const t = useTranslations("musica");
  const r = useReproductor();
  const c = cancionActual(r);
  const tono = useTono(c);
  const subtitulo = useSubtitulo();
  const lugar = usePathname();
  useEffect(iniciarReproductor, []);
  const hay = !!c;
  const conDatos = !!r.datos;
  useEffect(() => { if (hay && !conDatos) void cargarMusica(); }, [hay, conDatos]);
  // Una app abierta a pantalla completa no lleva nada encima; la música sigue.
  if (!c || /^\/media\/./.test(lugar)) return null;
  return (
    <>
      <section className="barra-musica" aria-label={t("reproductor")} style={color(tono)}>
        <div className="flex min-w-0 items-center gap-2">
          <button type="button" className="flex min-w-0 items-center gap-3 rounded-lg text-left" aria-label={t("abrirPantalla", { titulo: c.titulo })} onClick={() => verCompleta("letra")}>
            <Portada c={c} className="size-12 rounded-lg" />
            <span className="min-w-0"><span className="block truncate text-sm font-semibold">{c.titulo}</span><span className="block truncate text-xs text-tenue">{r.fallo ? t("noSuena", { titulo: r.fallo }) : subtitulo(c)}</span></span>
          </button>
          <BotonFavorita c={c} className="solo-ancho" />
        </div>
        <div className="md:w-full md:max-w-xl md:justify-self-center">
          <Botones />
          <div className="max-md:hidden"><Avance /></div>
        </div>
        <div className="flex items-center justify-end gap-0.5 max-md:hidden">
          {VISTAS.map((v) => <button key={v} type="button" className={`boton-redondo ${v === "cola" ? "" : "solo-muy-ancho"}`} aria-label={t(`vistas.${v}`)} title={t(`vistas.${v}`)} onClick={() => verCompleta(v)}><IconoMusica que={v} /></button>)}
          <Volumen className="w-32 max-lg:hidden" />
          <button type="button" className="boton-redondo" aria-label={t("cerrarReproductor")} title={t("cerrarReproductor")} onClick={cerrarReproductor}><IconoMusica que="cerrar" className="size-4" /></button>
        </div>
      </section>
      <Completa c={c} tono={tono} />
    </>
  );
}

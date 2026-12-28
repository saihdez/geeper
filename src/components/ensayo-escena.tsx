"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SEGUNDOS_TOMA, type PlanEnsayado } from "@/lib/accion";
import { ALTURAS_TOMA, MOVIMIENTOS_TOMA, PLANOS_TOMA, type CamaraToma } from "@/lib/ensayo";
import { dibujar, nuevoLienzo } from "@/lib/ensayo-dibujo";
import type { Formato } from "@/lib/esquema";
import { Aviso, postJson, useSondeo } from "./comun";

const TAMANO: Record<Formato, [number, number]> = { "9:16": [360, 640], "16:9": [640, 360], "1:1": [420, 420] };
const CUADROS_POR_SEGUNDO = 24;
const OPCIONES = { mueve: Object.keys(MOVIMIENTOS_TOMA), plano: Object.keys(PLANOS_TOMA), altura: Object.keys(ALTURAS_TOMA) } as { [K in keyof CamaraToma]: CamaraToma[K][] };

/** El ensayo que vale para lo escrito: si cambia la idea o la duración, deja de mostrarse. */
export function useEnsayo(que: string, tomas: number) {
  const clave = JSON.stringify([que.trim(), tomas]);
  const [hecho, guardar] = useState<{ clave: string; plan: PlanEnsayado } | null>(null);
  const [seguir, setSeguir] = useState(false);
  const plan = hecho?.clave === clave ? hecho.plan : undefined;
  return { que, tomas, plan, seguir, setSeguir, /** Lo que se suma al pedido de filmar. */ pedido: plan ? { plan, seguirCamara: seguir } : {}, poner: (plan: PlanEnsayado) => guardar({ clave, plan }), quitar: () => guardar(null) };
}

/** «Ver un ensayo»: la escena con formas simples, para elegir la cámara antes de filmar. */
export function EnsayoEscena({ ensayo, formato, enviando }: { ensayo: ReturnType<typeof useEnsayo>; formato: Formato; enviando: boolean }) {
  const t = useTranslations("ensayo");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const { plan } = ensayo;
  async function pedir() {
    setOcupado(true);
    setError("");
    try {
      ensayo.poner((await postJson<{ plan: PlanEnsayado }>("/api/accion/ensayo", { que: ensayo.que, tomas: ensayo.tomas })).plan);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setOcupado(false);
    }
  }
  return (
    <section className="tarjeta space-y-3 p-3" aria-label={t("titulo")} aria-busy={ocupado}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" className="boton" disabled={ocupado || enviando || ensayo.que.trim().length < 8} onClick={() => void pedir()}>
          {ocupado ? t("armando") : plan ? t("otra") : t("ver")}
        </button>
        {plan && <button type="button" className="min-h-10 text-sm text-enlace underline" disabled={enviando} onClick={ensayo.quitar}>{t("quitar")}</button>}
        <p className="min-w-0 flex-1 basis-56 text-xs text-tenue" role="status">{ocupado ? t("espera") : plan ? t("listo") : t("explica")}</p>
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {plan && <VisorEnsayo plan={plan} formato={formato} alCambiar={ensayo.poner} />}
      {plan && (
        <label className="flex min-h-10 cursor-pointer items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[var(--color-acento)]" checked={ensayo.seguir} disabled={enviando} onChange={(e) => ensayo.setSeguir(e.target.checked)} />
          <span>{t("seguir")}<span className="block text-xs text-tenue">{t("seguirExplica")}</span></span>
        </label>
      )}
    </section>
  );
}

/** En el proyecto, mientras se filma: qué se está filmando. */
export function EnsayoProyecto({ id }: { id: string }) {
  const t = useTranslations("ensayo");
  const { datos } = useSondeo<{ ensayo: { plan: PlanEnsayado; formato: Formato } | null }>(`/api/proyectos/${id}/ensayo`, (d) => (d?.ensayo ? 60_000 : 4000));
  if (!datos?.ensayo) return null;
  return (
    <section className="tarjeta space-y-3 p-3">
      <h2 className="titulo-grupo">{t("titulo")}</h2>
      <p className="text-sm text-tenue">{t("filmando")}</p>
      <VisorEnsayo plan={datos.ensayo.plan} formato={datos.ensayo.formato} />
    </section>
  );
}

function VisorEnsayo({ plan, formato, alCambiar }: { plan: PlanEnsayado; formato: Formato; /** Sin esto, sólo se mira. */ alCambiar?: (plan: PlanEnsayado) => void }) {
  const t = useTranslations("ensayo");
  const lienzo = useRef<HTMLCanvasElement>(null);
  const barras = useRef<(HTMLSpanElement | null)[]>([]);
  const segundo = useRef(0);
  const [andando, setAndando] = useState(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  /** La toma que se repite sola y se puede cambiar; sin elegir, se ven todas seguidas. */
  const [elegida, setElegida] = useState<number | null>(null);
  const n = plan.tomas.length;
  const [ancho, alto] = TAMANO[formato];
  const camara = elegida === null ? null : plan.tomas[elegida]?.camara;

  useEffect(() => {
    const ctx = lienzo.current?.getContext("2d");
    if (!ctx) return;
    const memoria = nuevoLienzo(ancho, alto);
    const imagen = new ImageData(memoria.rgba, ancho, alto);
    const desde = elegida === null ? 0 : elegida * SEGUNDOS_TOMA;
    const dura = (elegida === null ? n : 1) * SEGUNDOS_TOMA;
    const pintar = () => {
      const s = desde + ((((segundo.current - desde) % dura) + dura) % dura);
      const i = Math.min(Math.floor(s / SEGUNDOS_TOMA), n - 1);
      const enToma = s - i * SEGUNDOS_TOMA;
      dibujar(memoria, plan, i, enToma / SEGUNDOS_TOMA, enToma);
      ctx.putImageData(imagen, 0, 0);
      barras.current.forEach((b, k) => { if (b) b.style.transform = `scaleX(${k < i && elegida === null ? 1 : k === i ? enToma / SEGUNDOS_TOMA : 0})`; });
    };
    pintar();
    if (!andando) return;
    let aLaVista = true;
    const observador = new IntersectionObserver(([x]) => { aLaVista = !!x?.isIntersecting; });
    observador.observe(ctx.canvas);
    let antes = performance.now();
    let pedido = requestAnimationFrame(function paso(ahora) {
      pedido = requestAnimationFrame(paso);
      const pasaron = (ahora - antes) / 1000;
      if (pasaron < 1 / CUADROS_POR_SEGUNDO - 0.002) return;
      antes = ahora;
      if (!aLaVista) return;
      // Al volver de otra pestaña no salta lo que estuvo escondido.
      segundo.current += Math.min(pasaron, 0.25);
      pintar();
    });
    return () => { cancelAnimationFrame(pedido); observador.disconnect(); };
  }, [plan, ancho, alto, n, elegida, andando]);

  function elegir(i: number) {
    segundo.current = i * SEGUNDOS_TOMA;
    setElegida(elegida === i ? null : i);
  }
  function cambiar(parte: Partial<CamaraToma>) {
    if (elegida === null || !alCambiar) return;
    segundo.current = elegida * SEGUNDOS_TOMA;
    alCambiar({ ...plan, tomas: plan.tomas.map((x, i) => (i === elegida ? { ...x, camara: { ...x.camara, ...parte } } : x)) });
  }
  const lista = <K extends keyof CamaraToma>(parte: K) => (
    <label className="block min-w-0">
      <span className="etiqueta">{t(`partes.${parte}` as "partes.mueve")}</span>
      <select className="campo" value={camara![parte]} onChange={(e) => cambiar({ [parte]: e.target.value } as Partial<CamaraToma>)}>
        {OPCIONES[parte].map((o) => <option key={o} value={o}>{t(`${parte}.${o}` as "mueve.sigue")}</option>)}
      </select>
    </label>
  );

  return (
    <div className="flex flex-wrap items-start gap-4">
      <canvas ref={lienzo} width={ancho} height={alto} role="img" aria-label={t("dibujo", { n })}
        className="siempre-oscuro max-h-[min(24rem,50svh)] max-sm:max-h-[38svh] max-w-full rounded-[var(--radius-control)]" style={{ aspectRatio: `${ancho} / ${alto}` }} />
      <div className="min-w-0 flex-1 basis-64 space-y-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t("tomas")}>
          <button type="button" className="boton min-w-24" onClick={() => setAndando(!andando)}>{andando ? t("pausar") : t("reproducir")}</button>
          {plan.tomas.map((_, i) => (
            <button key={i} type="button" className="opcion relative overflow-hidden" aria-pressed={elegida === i} onClick={() => elegir(i)}>
              {t("toma", { n: i + 1 })}
              <span ref={(b) => { barras.current[i] = b; }} aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[3px] origin-left bg-acento" style={{ transform: "scaleX(0)" }} />
            </button>
          ))}
        </div>
        {camara && alCambiar
          ? <div className="grid gap-3 sm:grid-cols-3">{lista("mueve")}{lista("plano")}{lista("altura")}</div>
          : <p className="text-sm text-tenue">{alCambiar ? t("tocaToma") : t("tocaVer")}</p>}
      </div>
    </div>
  );
}

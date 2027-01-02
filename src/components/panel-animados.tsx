"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useDinamico } from "@/i18n/paneles";
import { cajaAnimado, celda, cuadroEn, duracionNatural, efectoAnimado, EFECTOS_ANIMADOS, GRUPOS_ANIMADOS, type EfectoAnimado, type Tamano } from "@/lib/efectos-animados";
import type { Animado } from "@/lib/esquema";
import { numero, postJson, useSondeo } from "./comun";

const TAMANOS: Tamano[] = ["chico", "medio", "grande", "cubrir"];
const LUGARES = [
  { id: "arriba", y: 0.22 },
  { id: "medio", y: 0.5 },
  { id: "abajo", y: 0.78 },
] as const;
const LADOS = [
  { id: "izquierda", x: 0.25 },
  { id: "centro", x: 0.5 },
  { id: "derecha", x: 0.75 },
] as const;

/** El efecto en movimiento, con el mismo cálculo de cuadro que el video. Cabe en un cuadrado de `lado` px. */
function Miniatura({ e, lado }: { e: EfectoAnimado; lado: number }) {
  const [t, setT] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const inicio = Date.now();
    const total = e.cuadros / e.fps + (e.bucle ? 0 : 0.6);
    const reloj = setInterval(() => setT(((Date.now() - inicio) / 1000) % total), 1000 / e.fps);
    return () => clearInterval(reloj);
  }, [e]);
  const k = lado / Math.max(e.ancho, e.alto);
  const { col, fila } = celda(e, cuadroEn(e, t || e.cuadros / e.fps / 2));
  return (
    <span className="flex items-center justify-center rounded bg-black" style={{ width: lado, height: lado }} aria-hidden>
      <span style={{
        width: e.ancho * k, height: e.alto * k, imageRendering: "pixelated",
        backgroundImage: `url(/api/efectos-animados/${e.id})`,
        backgroundSize: `${e.ancho * k * e.columnas}px ${e.alto * k * Math.ceil(e.cuadros / e.columnas)}px`,
        backgroundPosition: `${-col * e.ancho * k}px ${-fila * e.alto * k}px`,
      }} />
    </span>
  );
}

/** «Añadir efecto animado»: elegir viéndolo, dónde, de qué tamaño y en qué escena. Sin tarjeta de video. */
export function PanelAnimados({ proyectoId, escenas, formato, ocupado, alCambiar }: {
  proyectoId: string; escenas: { numero: number; inicio: number }[]; formato: string; ocupado: boolean; alCambiar: () => void;
}) {
  const t = useTranslations("paneles.animados");
  const dinamico = useDinamico("animados");
  const nombreEfecto = (id: string, reserva: string) => dinamico(`efectos.${id}`, reserva);
  const { datos, recargar } = useSondeo<{ animados: Animado[] }>(`/api/proyectos/${proyectoId}/animados`, () => 60_000);
  const [abierto, setAbierto] = useState(false);
  const [grupo, setGrupo] = useState<string>("fuego");
  const [elegido, setElegido] = useState("campfire");
  const [tamano, setTamano] = useState<Tamano>("medio");
  const [x, setX] = useState(0.5);
  const [y, setY] = useState(0.5);
  const [escena, setEscena] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const e = efectoAnimado(elegido)!;
  const [W, H] = formato === "16:9" ? [1920, 1080] : formato === "1:1" ? [1080, 1080] : [1080, 1920];
  const caja = cajaAnimado(e, tamano, x, y, W, H);
  const pct = (v: number, total: number) => `${(v / total) * 100}%`;

  async function enviar(edicion: object) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion });
      await recargar();
      alCambiar();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  const boton = (activo: boolean) => `rounded border px-2 py-1 text-xs ${activo ? "border-acento bg-acento/10 text-white" : "border-borde hover:bg-white/5"}`;
  const puestos = datos?.animados ?? [];

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-animados">
      <div>
        <h2 id="titulo-animados" className="font-medium">{t("titulo")}</h2>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>
      {puestos.length > 0 && (
        <ul className="space-y-1 text-sm">
          {puestos.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-2">
              <span>{t("item", { nombre: nombreEfecto(a.efecto, efectoAnimado(a.efecto)?.nombre ?? a.efecto), inicio: numero(a.inicio, 1), duracion: numero(a.duracion, 1) })}</span>
              <button type="button" className="boton py-0.5 text-xs" disabled={ocupado || enviando} onClick={() => void enviar({ tipo: "quitarAnimado", id: a.id })}>{t("quitar")}</button>
            </li>
          ))}
        </ul>
      )}
      {!abierto ? (
        <button type="button" className="boton" onClick={() => setAbierto(true)}>{t("anadir")}</button>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1" role="group" aria-label={t("tipoEfecto")}>
            {Object.entries(GRUPOS_ANIMADOS).map(([id, reserva]) => (
              <button key={id} type="button" aria-pressed={grupo === id} className={boton(grupo === id)} onClick={() => setGrupo(id)}>{dinamico(`grupos.${id}`, reserva)}</button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("efecto")}>
            {EFECTOS_ANIMADOS.filter((o) => o.grupo === grupo).map((o) => (
              <button key={o.id} type="button" role="radio" aria-checked={elegido === o.id} onClick={() => { setElegido(o.id); if (o.grupo === "clima") setTamano("cubrir"); }}
                className={`flex w-[108px] flex-col items-center gap-1 rounded-lg border p-1.5 text-center text-xs ${elegido === o.id ? "border-acento bg-acento/10" : "border-borde hover:bg-white/5"}`}>
                <Miniatura e={o} lado={90} />
                {nombreEfecto(o.id, o.nombre)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="relative shrink-0 overflow-hidden rounded border border-borde bg-black" style={{ width: 120, aspectRatio: `${W} / ${H}` }} aria-hidden>
              <div className="absolute border border-dashed border-acento" style={{ left: pct(caja.x, W), top: pct(caja.y, H), width: pct(caja.w, W), height: pct(caja.h, H) }} />
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1" role="group" aria-label={t("tamano")}>
                {TAMANOS.map((k) => (
                  <button key={k} type="button" aria-pressed={tamano === k} className={boton(tamano === k)} onClick={() => setTamano(k)}>{t(`tamanos.${k}`)}</button>
                ))}
              </div>
              {tamano !== "cubrir" && (
                <>
                  <div className="flex flex-wrap gap-1" role="group" aria-label={t("altura")}>
                    {LUGARES.map((l) => <button key={l.id} type="button" aria-pressed={y === l.y} className={boton(y === l.y)} onClick={() => setY(l.y)}>{t(`lugares.${l.id}`)}</button>)}
                  </div>
                  <div className="flex flex-wrap gap-1" role="group" aria-label={t("lado")}>
                    {LADOS.map((l) => <button key={l.id} type="button" aria-pressed={x === l.x} className={boton(x === l.x)} onClick={() => setX(l.x)}>{t(`lados.${l.id}`)}</button>)}
                  </div>
                </>
              )}
              <label className="block text-xs">
                {t("enQueEscena")}{" "}
                <select className="campo w-auto py-1" value={escena} onChange={(ev) => setEscena(Number(ev.target.value))}>
                  {escenas.map((s, i) => <option key={s.numero} value={i}>{t("escena", { numero: s.numero })}</option>)}
                </select>
              </label>
              <button type="button" className="boton boton-primario" disabled={ocupado || enviando || !escenas.length}
                onClick={() => void enviar({ tipo: "agregarAnimado", animado: { efecto: elegido, inicio: +(escenas[escena]?.inicio ?? 0).toFixed(3), duracion: duracionNatural(e), x, y, tamano } })}>
                {t("ponerlo")}
              </button>
            </div>
          </div>
        </div>
      )}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </section>
  );
}

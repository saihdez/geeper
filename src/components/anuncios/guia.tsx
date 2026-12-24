"use client";
import { SelectorModelo } from "@/components/selector-modelo";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ETAPAS, type Paso } from "@/lib/anuncios/siguiente";
import { useFraseAnuncios } from "@/i18n/anuncios";
import { lineaBasadoEn } from "@/lib/estadisticas/aprendizaje";
import { Aviso } from "../comun";
import { UsarDatos } from "../usar-datos";
import type { Ctx } from "./campana";

const ETAPA_ID = ["negocio", "ideas", "videos", "revision", "prueba", "lanzar"] as const;

/** «Propónme ideas»: borradores del modelo local, con aviso de GPU y espera visible. */
export function BotonIdeas({ ctx, texto, primario = false, ancho = false }: { ctx: Ctx; texto?: string; primario?: boolean; ancho?: boolean }) {
  const t = useTranslations("anuncios.guia");
  const [fase, setFase] = useState<"nada" | "confirmar" | "pensando">("nada");
  const [segundos, setSegundos] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [basado, setBasado] = useState<string | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);

  useEffect(() => {
    if (fase !== "pensando") return;
    const t0 = Date.now();
    const i = setInterval(() => setSegundos(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(i);
  }, [fase]);

  async function pedir() {
    setFase("pensando");
    setSegundos(0);
    setError(null);
    setBasado(null);
    try {
      const r = (await ctx.accion({ tipo: "ideas", usarDatos })) as { nuevas: string[]; basadoEn?: number };
      setBasado(lineaBasadoEn(r.basadoEn));
      setFase("nada");
      ctx.irA("conceptos", r.nuevas[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setFase("nada");
    }
  }

  return (
    <div className={ancho ? "w-full" : ""}>
      {fase === "nada" && (
        <button className={`boton ${primario ? "boton-primario" : ""} ${ancho ? "w-full justify-center" : ""}`} onClick={() => setFase("confirmar")}>
          <span aria-hidden>✦</span> {texto ?? t("proponme")}
        </button>
      )}
      {fase === "confirmar" && (
        <div className="space-y-2 rounded-lg border border-amber-800 bg-amber-950/30 p-3 text-sm">
          <p>{t("aviso")}</p>
          <SelectorModelo tarea="anuncios" />
          {!ctx.datos.brief.productoDimerso && <UsarDatos para="anuncios" marca={ctx.datos.brief.marca} usar={usarDatos} alCambiar={setUsarDatos} />}
          <p className="text-tenue">{t("borradores")}</p>
          <div className="flex gap-2">
            <button className="boton boton-primario" onClick={() => void pedir()}>{t("pedir")}</button>
            <button className="boton" onClick={() => setFase("nada")}>{t("cancelar")}</button>
          </div>
        </div>
      )}
      {fase === "pensando" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-cyan-900 bg-cyan-950/30 p-3 text-sm">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent motion-reduce:animate-none" aria-hidden />
          {/* Lo que se anuncia no cambia cada segundo: el contador va fuera de la región viva. */}
          <span role="status">{t("pensando")} <span className="text-tenue">{t("pensandoNota")}</span></span>
          <span className="tabular-nums text-tenue" aria-hidden>{t("segundos", { n: segundos })}</span>
        </div>
      )}
      {error && <div className="mt-2"><Aviso tipo="error">{error}</Aviso></div>}
      {basado && <p className="mt-2 text-xs text-emerald-300" role="status">{basado}</p>}
    </div>
  );
}

/** Tarjeta fija arriba: en qué etapa va la campaña y qué hacer ahora, con un solo botón. */
export function SiguientePaso({ ctx, paso }: { ctx: Ctx; paso: Paso }) {
  const t = useTranslations("anuncios.guia");
  const fr = useFraseAnuncios();
  return (
    <section className={`rounded-xl border p-2.5 lg:p-3 ${paso.listo ? "border-emerald-800 bg-emerald-950/25" : "border-cyan-900 bg-cyan-950/25"}`} aria-labelledby="siguiente-paso">
      <ol className="mb-2 flex flex-wrap gap-x-1 gap-y-1 text-xs max-sm:hidden" aria-label={t("etapasLabel")}>
        {ETAPAS.map((etapa, i) => {
          const n = i + 1;
          const estado = n < paso.etapa ? "hecha" : n === paso.etapa ? "actual" : "pendiente";
          return (
            <li key={etapa} className="flex items-center gap-1" aria-current={estado === "actual" ? "step" : undefined}>
              <span className={`flex h-5 w-5 items-center justify-center rounded-full text-[0.65rem] font-bold ${
                estado === "hecha" ? "bg-emerald-700 text-white" : estado === "actual" ? "bg-cyan-500 text-black" : "bg-slate-800 text-slate-400"
              }`}>{estado === "hecha" ? "✓" : n}</span>
              <span className={estado === "actual" ? "font-semibold text-white" : "text-tenue"}>{t(`etapas.${ETAPA_ID[i]!}`)}</span>
              {n < ETAPAS.length && <span className="mx-1 text-slate-600" aria-hidden>›</span>}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-acento">
            {t("siguientePaso")}
            <span className="text-tenue sm:hidden"> · {paso.etapa}/{ETAPAS.length} {t(`etapas.${ETAPA_ID[paso.etapa - 1]!}`)}</span>
          </p>
          <h2 id="siguiente-paso" className="font-semibold lg:text-lg">{fr(paso.titulo)}</h2>
          <p className="text-sm text-slate-300 max-sm:hidden">{fr(paso.detalle)}</p>
        </div>
        {paso.accion === "ideas" ? (
          <div className="flex flex-wrap items-start gap-2">
            <BotonIdeas ctx={ctx} primario />
            <button className="boton" onClick={() => ctx.irA("conceptos")}>{t("escribirla")}</button>
          </div>
        ) : (
          <button className="boton boton-primario" onClick={() => ctx.irA(paso.ir, paso.concepto)}>{fr(paso.boton)}</button>
        )}
      </div>
    </section>
  );
}

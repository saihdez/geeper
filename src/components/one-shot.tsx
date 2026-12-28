"use client";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ANIMOS } from "@/lib/animos-musica";
import { DURACIONES_ONE_SHOT, MAX_ONE_SHOT, MIN_ONE_SHOT, minutosOneShot, SEGUNDOS_ONE_SHOT, TEXTO_ONE_SHOT, tramosOneShot } from "@/lib/one-shot";
import { ruta } from "@/lib/web";
import type { AvatarV } from "./avatares";
import { Aviso, LineaFalta, postJson, useSondeo } from "./comun";
import { ElegirElementos } from "./elementos";
import { ElegirPersona } from "./elegir-persona";
import { Pastillas } from "./video-modelo";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

/** 0 es «Otra duración». */
const DURA = [...SEGUNDOS_ONE_SHOT, ...DURACIONES_ONE_SHOT, 0] as const;

/** «One-shot»: dos textos y un botón; sale un clip continuo en «Mis videos». */
export function PaginaOneShot() {
  const titulo = useTranslations("destinos")("oneShot.titulo");
  const t = useTranslations("oneShot");
  const tForma = useTranslations("formas");
  const router = useRouter();
  const [imagen, setImagen] = useState("");
  const [movimiento, setMovimiento] = useState("");
  const [formato, setFormato] = useState<(typeof FORMATOS)[number]>("9:16");
  const [animo, setAnimo] = useState("");
  const [dura, setDura] = useState<(typeof DURA)[number]>(5);
  const [otra, setOtra] = useState({ min: "2", seg: "0" });
  const segundos = dura || Number(otra.min) * 60 + Number(otra.seg);
  const duraBien = Number.isInteger(segundos) && segundos >= MIN_ONE_SHOT && segundos <= MAX_ONE_SHOT;
  // «Un solo clip» en su tarjeta (avatares.tsx) lo trae elegido.
  const [avatar, setAvatar] = useState(useSearchParams().get("avatar"));
  const { datos: lib } = useSondeo<{ avatares: AvatarV[] }>("/api/avatares", 15_000);
  const personas = lib?.avatares.filter((a) => a.origen === "descripcion") ?? [];
  const persona = personas.find((a) => a.id === avatar);
  const [elementos, setElementos] = useState<string[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/one-shot", { imagen, movimiento, formato, duracion: segundos, animo: animo || undefined, elementos: elementos.length ? elementos : undefined, avatar: (lib ? persona?.id : avatar) ?? undefined });
      router.push(`/proyectos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  function elegirDuracion() {
    return (
      <div>
        <Pastillas nombre="segundos" titulo={t("dura")} valor={dura} opciones={DURA.map((n) => [n, !n ? t("otra") : n < 60 ? t("segundos", { n }) : t("minutos", { n: n / 60 })])} elegir={setDura} />
        {dura === 0 && (
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <div><label className="etiqueta" htmlFor="one-shot-min">{t("otraMinutos")}</label><input id="one-shot-min" type="number" className="campo w-24" min={0} max={MAX_ONE_SHOT / 60} value={otra.min} onChange={(e) => setOtra({ ...otra, min: e.target.value })} /></div>
            <div><label className="etiqueta" htmlFor="one-shot-seg">{t("otraSegundos")}</label><input id="one-shot-seg" type="number" className="campo w-24" min={0} max={59} value={otra.seg} onChange={(e) => setOtra({ ...otra, seg: e.target.value })} /></div>
            <p className="pb-2 text-xs text-tenue">{t("otraNota")}</p>
          </div>
        )}
        {segundos > 5 && <p className="mt-1 text-xs text-tenue">{t("largo")}{segundos > 10 && ` ${t("muyLargo")}`}{duraBien && tramosOneShot(segundos).length > 1 && ` ${t("porTramos")}`}</p>}
      </div>
    );
  }

  function botonCrearClip() {
    const faltan = [imagen.trim().length < 3 && t("faltaImagen"), movimiento.trim().length < 3 && t("faltaMovimiento"), !duraBien && t("faltaDura")].filter((x) => x !== false);
    const minutos = duraBien ? minutosOneShot(segundos) + (animo ? 3 : 0) : 0;
    return (
      <div className="space-y-2">
        <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby="falta-one-shot">{enviando ? t("creando") : t("crear")}</button>
        <LineaFalta id="falta-one-shot" faltan={faltan} />
        {duraBien && <p className="text-sm text-tenue">{t("tarda", { min: minutos, horas: minutos < 120 ? 0 : Math.round(minutos / 60) })}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h1 className="titulo-pagina">{titulo}</h1>
      <form onSubmit={enviar} className="space-y-4">
        <p className="text-sm text-tenue">{t("intro")}</p>
        <fieldset className="space-y-2">
          <legend className="etiqueta">{t("quien")}</legend>
          {personas.length > 0 && <ElegirPersona avatares={personas} valor={persona?.id ?? null} elegir={setAvatar} ninguno={t("nadie")} />}
          <p className="text-xs text-tenue">
            {persona ? t("conPersona", { nombre: persona.nombre }) : t("quienNota")}{" "}
            <a href={ruta("/avatares")} target="_blank" rel="noopener" className="text-enlace underline">{t("crearPersona")}</a>
          </p>
        </fieldset>
        <div className="grid gap-5 lg:grid-cols-2">
          <div>
            <label className="etiqueta" htmlFor="one-shot-imagen">{persona ? t("escena", { nombre: persona.nombre }) : t("imagen")}</label>
            <textarea id="one-shot-imagen" className="campo min-h-28 max-lg:min-h-20" maxLength={TEXTO_ONE_SHOT} value={imagen} onChange={(e) => setImagen(e.target.value)} placeholder={persona ? t("escenaEjemplo") : t("imagenEjemplo")} />
          </div>
          <div>
            <label className="etiqueta" htmlFor="one-shot-movimiento">{t("movimiento")}</label>
            <textarea id="one-shot-movimiento" className="campo min-h-28 max-lg:min-h-20" maxLength={TEXTO_ONE_SHOT} value={movimiento} onChange={(e) => setMovimiento(e.target.value)} placeholder={persona ? t("movimientoPersona") : t("movimientoEjemplo")} />
          </div>
        </div>
        <ElegirElementos valor={elementos} cambiar={setElementos} tipos={["producto", "lugar"]} />
        <details className="tarjeta space-y-3 p-3" onInvalidCapture={e => { e.currentTarget.open = true; }}>
          <summary className="cursor-pointer text-sm">{t("forma")} · {formato} · {duraBien ? t("segundos", { n: segundos }) : t("faltaDura")} · {animo ? t("musica") : t("sinMusica")}</summary>
        <Pastillas nombre="formato" titulo={t("forma")} valor={formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={setFormato} />
        {elegirDuracion()}
        <div>
          <label className="etiqueta" htmlFor="one-shot-musica">{t("musica")}</label>
          <select id="one-shot-musica" className="campo" value={animo} onChange={(e) => setAnimo(e.target.value)}>
            <option value="">{t("sinMusica")}</option>
            {Object.keys(ANIMOS).map((id) => <option key={id} value={id}>{t(`animos.${id}` as "animos.upbeat")}</option>)}
          </select>
        </div>
        </details>
        {error && <Aviso tipo="error">{error}</Aviso>}
        {botonCrearClip()}
      </form>
    </div>
  );
}

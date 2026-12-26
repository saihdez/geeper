"use client";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ANIMOS } from "@/lib/animos-musica";
import { DURACIONES_ONE_SHOT, pasadasOneShot, SEGUNDOS_ONE_SHOT, TEXTO_ONE_SHOT } from "@/lib/one-shot";
import { ruta } from "@/lib/web";
import type { AvatarV } from "./avatares";
import { Aviso, LineaFalta, postJson, useSondeo } from "./comun";
import { ElegirPersona } from "./elegir-persona";
import { Pastillas } from "./video-modelo";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

const DURA = [...SEGUNDOS_ONE_SHOT, ...DURACIONES_ONE_SHOT] as const;

/** «One-shot»: dos textos y un botón; sale un clip continuo en «Mis videos». */
export function PaginaOneShot() {
  const titulo = useTranslations("destinos")("oneShot.titulo");
  const t = useTranslations("oneShot");
  const tForma = useTranslations("formas");
  const router = useRouter();
  const [imagen, setImagen] = useState("");
  const [movimiento, setMovimiento] = useState("");
  const [formato, setFormato] = useState<(typeof FORMATOS)[number]>("9:16");
  const [segundos, setSegundos] = useState<(typeof DURA)[number]>(5);
  const [animo, setAnimo] = useState("");
  // «Un solo clip» en su tarjeta (avatares.tsx) lo trae elegido.
  const [avatar, setAvatar] = useState(useSearchParams().get("avatar"));
  const { datos: lib } = useSondeo<{ avatares: AvatarV[] }>("/api/avatares", 15_000);
  const personas = lib?.avatares.filter((a) => a.origen === "descripcion") ?? [];
  const persona = personas.find((a) => a.id === avatar);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = [imagen.trim().length < 3 && t("faltaImagen"), movimiento.trim().length < 3 && t("faltaMovimiento")].filter((x) => x !== false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/one-shot", { imagen, movimiento, formato, ...(segundos > 10 ? { duracion: segundos } : { segundos }), animo: animo || undefined, avatar: (lib ? persona?.id : avatar) ?? undefined });
      router.push(`/proyectos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-3">
      <h1 className="titulo-pagina">{titulo}</h1>
      <form onSubmit={enviar} className="space-y-5">
        <p className="text-sm text-tenue">{t("intro")}</p>
        <fieldset className="space-y-2">
          <legend className="etiqueta">{t("quien")}</legend>
          {personas.length > 0 && <ElegirPersona avatares={personas} valor={persona?.id ?? null} elegir={setAvatar} ninguno={t("nadie")} />}
          <p className="text-xs text-tenue">
            {persona ? t("conPersona", { nombre: persona.nombre }) : t("quienNota")}{" "}
            <a href={ruta("/avatares")} target="_blank" rel="noopener" className="text-enlace underline">{t("crearPersona")}</a>
          </p>
        </fieldset>
        <div>
          <label className="etiqueta" htmlFor="one-shot-imagen">{persona ? t("escena", { nombre: persona.nombre }) : t("imagen")}</label>
          <textarea id="one-shot-imagen" className="campo min-h-28" maxLength={TEXTO_ONE_SHOT} value={imagen} onChange={(e) => setImagen(e.target.value)} placeholder={persona ? t("escenaEjemplo") : t("imagenEjemplo")} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="one-shot-movimiento">{t("movimiento")}</label>
          <textarea id="one-shot-movimiento" className="campo min-h-28" maxLength={TEXTO_ONE_SHOT} value={movimiento} onChange={(e) => setMovimiento(e.target.value)} placeholder={persona ? t("movimientoPersona") : t("movimientoEjemplo")} />
        </div>
        <Pastillas nombre="formato" titulo={t("forma")} valor={formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={setFormato} />
        <div>
          <Pastillas nombre="segundos" titulo={t("dura")} valor={segundos} opciones={DURA.map((n) => [n, t("segundos", { n })])} elegir={setSegundos} />
          {segundos > 5 && <p className="mt-1 text-xs text-tenue">{t("largo")}{segundos > 10 && ` ${t("muyLargo")}`}</p>}
        </div>
        <div>
          <label className="etiqueta" htmlFor="one-shot-musica">{t("musica")}</label>
          <select id="one-shot-musica" className="campo" value={animo} onChange={(e) => setAnimo(e.target.value)}>
            <option value="">{t("sinMusica")}</option>
            {Object.keys(ANIMOS).map((id) => <option key={id} value={id}>{t(`animos.${id}` as "animos.upbeat")}</option>)}
          </select>
        </div>
        {error && <Aviso tipo="error">{error}</Aviso>}
        <div className="space-y-2">
          <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby="falta-one-shot">{enviando ? t("creando") : t("crear")}</button>
          <LineaFalta id="falta-one-shot" faltan={faltan} />
          <p className="text-sm text-tenue">{t("tarda", { min: 5 + 6 * pasadasOneShot(segundos) + (animo ? 3 : 0) })}</p>
        </div>
      </form>
    </div>
  );
}

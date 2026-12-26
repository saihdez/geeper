"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ANIMOS } from "@/lib/animos-musica";
import { SEGUNDOS_ONE_SHOT, TEXTO_ONE_SHOT } from "@/lib/one-shot";
import { Aviso, LineaFalta, postJson } from "./comun";
import { Pastillas } from "./video-modelo";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

/** «One-shot»: dos textos y un botón; sale un clip continuo en «Mis videos». */
export function PaginaOneShot() {
  const titulo = useTranslations("destinos")("oneShot.titulo");
  const t = useTranslations("oneShot");
  const tForma = useTranslations("formas");
  const router = useRouter();
  const [imagen, setImagen] = useState("");
  const [movimiento, setMovimiento] = useState("");
  const [formato, setFormato] = useState<(typeof FORMATOS)[number]>("9:16");
  const [segundos, setSegundos] = useState<(typeof SEGUNDOS_ONE_SHOT)[number]>(5);
  const [animo, setAnimo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = [imagen.trim().length < 3 && t("faltaImagen"), movimiento.trim().length < 3 && t("faltaMovimiento")].filter((x) => x !== false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/one-shot", { imagen, movimiento, formato, segundos, animo: animo || undefined });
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
        <div>
          <label className="etiqueta" htmlFor="one-shot-imagen">{t("imagen")}</label>
          <textarea id="one-shot-imagen" className="campo min-h-28" maxLength={TEXTO_ONE_SHOT} value={imagen} onChange={(e) => setImagen(e.target.value)} placeholder={t("imagenEjemplo")} />
        </div>
        <div>
          <label className="etiqueta" htmlFor="one-shot-movimiento">{t("movimiento")}</label>
          <textarea id="one-shot-movimiento" className="campo min-h-28" maxLength={TEXTO_ONE_SHOT} value={movimiento} onChange={(e) => setMovimiento(e.target.value)} placeholder={t("movimientoEjemplo")} />
        </div>
        <Pastillas nombre="formato" titulo={t("forma")} valor={formato} opciones={FORMATOS.map((f) => [f, `${tForma(`${f}.nombre`)} ${f}`])} elegir={setFormato} />
        <div>
          <Pastillas nombre="segundos" titulo={t("dura")} valor={segundos} opciones={SEGUNDOS_ONE_SHOT.map((n) => [n, t("segundos", { n })])} elegir={setSegundos} />
          {segundos > 5 && <p className="mt-1 text-xs text-tenue">{t("largo")}</p>}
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
          <p className="text-sm text-tenue">{t("tarda", { min: 5 + (segundos > 5 ? 12 : 6) + (animo ? 3 : 0) })}</p>
        </div>
      </form>
    </div>
  );
}

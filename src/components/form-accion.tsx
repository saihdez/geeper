"use client";
import { MejorarVideo, useIdeaVideo } from "./mejorar-video";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SEGUNDOS_TOMA, TOMAS_ACCION } from "@/lib/accion";
import type { Formato } from "@/lib/esquema";
import { Aviso, LineaFalta, postJson } from "./comun";
import { EnsayoEscena, useEnsayo } from "./ensayo-escena";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

/** «Nuevo video → Una escena de acción»: se cuenta lo que pasa y se ve pasar, sin narrador. */
export function FormAccion() {
  const t = useTranslations("accion");
  const tEnsayo = useTranslations("ensayo");
  const router = useRouter();
  const idea = useIdeaVideo();
  const { texto: que, cambiar: setQue, sugerido } = idea;
  const [formaManual, setFormato] = useState<string>();
  const [duracionManual, setTomas] = useState<number>();
  const formato = formaManual ?? sugerido.formato;
  const tomas = duracionManual ?? sugerido.tomas;
  const ensayo = useEnsayo(que, tomas);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = que.trim().length < 8 ? [t("faltaQue")] : [];

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/accion", { que, formato, tomas, plan: ensayo.plan });
      router.push(`/proyectos/${r.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} className="space-y-5">
      <div>
        <label className="etiqueta" htmlFor="accion-que">{t("que")}</label>
        <textarea id="accion-que" className="campo min-h-28" maxLength={600} value={que} onChange={(e) => setQue(e.target.value)} placeholder={t("placeholder")} />
        <p className="mt-1 text-xs text-tenue">{t("consejo")}</p>
        <MejorarVideo idea={idea} objetivo={{ tipo: "clip", formato, tomas }} enviando={enviando} />
      </div>
      <AjustesClip formato={formato} tomas={tomas} setFormato={setFormato} setTomas={setTomas} />
      <EnsayoEscena ensayo={ensayo} formato={formato as Formato} enviando={enviando} />
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-1">
        <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby="falta-accion">{enviando ? t("creando") : ensayo.plan ? tEnsayo("filmar") : t("crear")}</button>
        <LineaFalta id="falta-accion" faltan={faltan} />
      </div>
    </form>
  );
}

export function AjustesClip({ formato, tomas, setFormato, setTomas }: {
  formato: string; tomas: number; setFormato: (valor: string) => void; setTomas: (valor: number) => void;
}) {
  const t = useTranslations("accion");
  const tForma = useTranslations("formas");
  return (
    <>
      <fieldset>
        <legend className="etiqueta">{t("dura")}</legend>
        <div className="flex flex-wrap gap-2">
          {TOMAS_ACCION.map((n) => (
            <label key={n} className="opcion">
              <input type="radio" name="accion-tomas" checked={tomas === n} onChange={() => setTomas(n)} className="sr-only" />
              {t("segundos", { n: n * SEGUNDOS_TOMA })}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="etiqueta">{t("forma")}</legend>
        <div className="flex flex-wrap gap-2">
          {FORMATOS.map((f) => (
            <label key={f} className="opcion">
              <input type="radio" name="accion-formato" checked={formato === f} onChange={() => setFormato(f)} className="sr-only" />
              {tForma(`${f}.nombre`)} <span className="text-xs text-tenue">{f}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="text-sm text-tenue">{t("tarda", { min: 5 + tomas * 6 })}</p>
    </>
  );
}

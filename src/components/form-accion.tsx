"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SEGUNDOS_TOMA, TOMAS_ACCION } from "@/lib/accion";
import { Aviso, LineaFalta, postJson } from "./comun";

const FORMATOS = ["9:16", "16:9", "1:1"] as const;

/** «Nuevo video → Una escena de acción»: se cuenta lo que pasa y se ve pasar, sin narrador. */
export function FormAccion() {
  const t = useTranslations("accion");
  const tForma = useTranslations("formas");
  const router = useRouter();
  const [que, setQue] = useState("");
  const [formato, setFormato] = useState<(typeof FORMATOS)[number]>("9:16");
  const [tomas, setTomas] = useState<number>(2);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const faltan = que.trim().length < 8 ? [t("faltaQue")] : [];

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError(null);
    try {
      const r = await postJson<{ id: string }>("/api/accion", { que, formato, tomas });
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
      </div>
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
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="space-y-1">
        <button className="boton boton-primario" disabled={enviando || faltan.length > 0} aria-describedby="falta-accion">{enviando ? t("creando") : t("crear")}</button>
        <LineaFalta id="falta-accion" faltan={faltan} />
      </div>
    </form>
  );
}

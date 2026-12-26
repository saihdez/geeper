"use client";
/** «Texto para LinkedIn»: la IA lo escribe con lo que dice el video; la persona elige cómo empieza, lo corrige y lo copia. */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { LINKEDIN, publicacionLinkedIn, type TextoLinkedIn } from "@/lib/texto-linkedin";
import { AVISO_DESPERTANDO, Aviso, postJson } from "./comun";
import { Copiar } from "./mensajes-clientes";
import { Plegable } from "./plegable";
import { SelectorModelo } from "./selector-modelo";
import { UsarDatos } from "./usar-datos";

function Contenido({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("ajustes.linkedin");
  const id = useId();
  const [s, setS] = useState<TextoLinkedIn | null>(null);
  const [gancho, setGancho] = useState("");
  const [cuerpo, setCuerpo] = useState("");
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);

  async function escribir() {
    setPensando(true);
    setError(null);
    try {
      const r = await postJson<TextoLinkedIn>(`/api/proyectos/${proyectoId}/sugerir-texto`, { red: "linkedin", usarDatos });
      setS(r);
      setGancho(r.ganchos[0]!);
      setCuerpo(r.cuerpo);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }

  const texto = publicacionLinkedIn(gancho, cuerpo);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="publicacion" />
        <button type="button" className="boton" disabled={pensando} onClick={() => void escribir()}>
          {pensando ? t("pensando") : s ? t("otraVez") : t("escribir")}
        </button>
        <span className="text-xs text-tenue" role="status">{pensando ? AVISO_DESPERTANDO : t("ayuda")}</span>
      </div>
      <UsarDatos para="publicacion" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />
      {error && <Aviso tipo="alerta">{error}</Aviso>}
      {s?.aviso && <Aviso tipo="alerta">{s.aviso}</Aviso>}
      {s && (
        <div className="space-y-3 border-t border-borde pt-3 text-sm">
          {s.sinRespaldo.length > 0 && <Aviso tipo="alerta">{t("sinRespaldo", { cifras: s.sinRespaldo.join(", ") })}</Aviso>}
          <fieldset className="space-y-2">
            <legend className="etiqueta">{t("empieza")}</legend>
            {s.ganchos.map((g) => (
              <label key={g} className="flex items-start gap-2">
                <input type="radio" name={`${id}-gancho`} className="mt-1 shrink-0" checked={gancho === g} onChange={() => setGancho(g)} />
                <span className="min-w-0 break-words">{g}</span>
              </label>
            ))}
          </fieldset>
          <div>
            <label className="etiqueta" htmlFor={`${id}-cuerpo`}>{t("sigue", { n: texto.length, max: LINKEDIN.maximo })}</label>
            <textarea id={`${id}-cuerpo`} className="campo min-h-48" maxLength={LINKEDIN.maximo - gancho.length - 2} value={cuerpo} onChange={(e) => setCuerpo(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Copiar key={texto} texto={texto} que={t("laPublicacion")} />
            <span className="text-xs text-tenue">{t("leelo")}</span>
          </div>
          {s.enlace && (
            <div className="space-y-1">
              <p className="text-xs text-tenue">{t("comentario")}</p>
              <p className="break-all">{s.enlace}</p>
              <Copiar texto={s.enlace} que={t("elEnlace")} />
            </div>
          )}
        </div>
      )}
    </>
  );
}

export function TextoParaLinkedIn({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("ajustes.linkedin");
  return (
    <Plegable titulo={t("titulo")} detalle={t("detalle")}>
      <Contenido proyectoId={proyectoId} />
    </Plegable>
  );
}

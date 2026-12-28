"use client";
import { useImperativeHandle, useState } from "react";
import { useTranslations } from "next-intl";
import { sugerirVideo } from "@/lib/video-libre";
import { MAX_MENSAJE } from "@/servicios/shady/contexto";
import { pedidoMejoraVideo, propuestaVideo, type ObjetivoVideo } from "@/servicios/shady/mejorar-video";
import { postJson } from "./comun";

// La IA puede mencionar una «toma» dentro de un guion o quitar «5 s».
// Conservamos el plan original al aceptar la redacción.
export function useIdeaVideo(inicial = "") {
  const [texto, escribir] = useState(inicial);
  const [original, guardar] = useState<string | null>(null);
  const sugerido = sugerirVideo(original ?? texto);
  function cambiar(valor: string) {
    escribir(valor);
    guardar(null);
  }
  function aplicar(valor: string) {
    guardar(original ?? texto);
    escribir(valor);
  }
  return { texto, cambiar, sugerido, aplicar, deshacer: original === null ? null : () => cambiar(original) };
}

export type PuenteIdea = { texto: string; recibir: (texto: string) => void };

export function usePuenteIdea(ref: React.Ref<PuenteIdea> | undefined, idea: ReturnType<typeof useIdeaVideo>, bloqueado: boolean) {
  useImperativeHandle(ref, () => ({ texto: bloqueado ? "" : idea.texto, recibir: texto => { if (!bloqueado) idea.cambiar(texto); } }));
}

const cabe = (texto: string) => texto.length <= 600 && !!texto.trim();

/** Devuelve true si hay que ofrecer el intercambio. Un destino vacío recibe la idea al cambiar de modo. */
export function transferirIdea(origen: PuenteIdea | null, destino: PuenteIdea | null, confirmar = false) {
  if (!origen || !destino || !cabe(origen.texto)) return false;
  if (!destino.texto && !confirmar) {
    destino.recibir(origen.texto);
    return false;
  }
  if (!cabe(destino.texto) || origen.texto === destino.texto) return false;
  if (!confirmar) return true;
  origen.recibir(destino.texto);
  destino.recibir(origen.texto);
  return false;
}

type Props = {
  idea: ReturnType<typeof useIdeaVideo>;
  objetivo: ObjetivoVideo;
  enviando: boolean;
};

export function MejorarVideo({ idea, objetivo, enviando }: Props) {
  // Al editar el borrador o cambiar un ajuste, una respuesta anterior deja de ser aplicable.
  return <Propuesta key={JSON.stringify([idea.texto, objetivo])} idea={idea} objetivo={objetivo} enviando={enviando} />;
}

function Propuesta({ idea, objetivo, enviando }: Props) {
  const t = useTranslations("nuevo");
  const [ocupado, esperar] = useState(false);
  const [propuesta, mostrar] = useState("");
  const [error, fallo] = useState("");
  async function mejorar() {
    const texto = pedidoMejoraVideo(idea.texto, objetivo);
    if (texto.length > MAX_MENSAJE) return fallo(t("ideaLarga"));
    esperar(true);
    fallo("");
    try {
      const r = await postJson<{ texto: string }>("/api/shady/charla", {
        modo: "charlar", motor: "auto", mensajes: [{ rol: "persona", texto }],
      });
      const nueva = propuestaVideo(r.texto, idea.texto, objetivo.tipo === "clip");
      if (nueva) mostrar(nueva);
      else fallo(t("sinMejora"));
    } catch (e) {
      fallo(e instanceof Error ? e.message : t("sinMejora"));
    } finally {
      esperar(false);
    }
  }
  return (
    <div className="mt-2 space-y-2 text-sm" aria-busy={ocupado}>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton" disabled={ocupado || enviando || idea.texto.trim().length < 3} onClick={mejorar}>
          <span aria-hidden="true" className="mr-1 text-cyan-300">✦</span>
          {ocupado ? t("mejorandoIdea") : propuesta ? t("otraMejora") : t("mejorarIdea")}
        </button>
        {idea.deshacer && <button type="button" disabled={enviando} className="text-enlace underline" onClick={idea.deshacer}>{t("recuperarIdea")}</button>}
      </div>
      {error && <p role="alert" className="text-amber-300">{error}</p>}
      {propuesta && <div role="region" aria-label={t("propuestaIA")} className="tarjeta max-w-3xl space-y-3 p-4">
        <p className="font-medium">{t("propuestaIA")}</p>
        <p aria-live="polite" className="leading-relaxed">{propuesta}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton boton-primario" disabled={ocupado || enviando} onClick={() => idea.aplicar(propuesta)}>{t("usarMejora")}</button>
          <button type="button" className="boton" disabled={ocupado} onClick={() => { mostrar(""); fallo(""); }}>{t("descartarMejora")}</button>
        </div>
      </div>}
    </div>
  );
}

"use client";
/** «Crear en Firefly» en una escena: el pedido listo para pegar, la página de Adobe y lo que se descargó de ella (src/lib/firefly.ts). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { pedidoFirefly, QUE_FIREFLY, urlFirefly, type QueFirefly } from "@/lib/firefly";
import { Aviso, postJson, useSondeo } from "./comun";
import { Pastillas } from "./video-modelo";

interface Props { proyectoId: string; escena: string; numero: number; descripcion: unknown; texto: string; segundos: number; formato: string; imagen: string | null; ocupado: boolean }

export function PanelFirefly(p: Props) {
  const t = useTranslations("firefly");
  // Se cuenta desde que se abre: lo que ya estaba en Descargas no aparece.
  const [desde, setDesde] = useState<number | null>(null);
  return (
    <details className="text-sm" onToggle={(e) => setDesde((e.target as HTMLDetailsElement).open ? Date.now() : null)}>
      <summary className="cursor-pointer text-tenue">{t("resumen")} <span className="text-xs">{t("resumenAyuda")}</span></summary>
      {desde !== null && <Pasos {...p} desde={desde} />}
    </details>
  );
}

function Pasos({ proyectoId, escena, numero, descripcion, texto, segundos, formato, imagen, ocupado, desde }: Props & { desde: number }) {
  const t = useTranslations("firefly");
  const [que, setQue] = useState<QueFirefly>("video");
  const [editado, setEditado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const [poniendo, setPoniendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [puesta, setPuesta] = useState(false);
  const { datos, error: sinDescargas } = useSondeo<{ descargas: { nombre: string; tipo: "video" | "imagen" | "audio" }[] }>(`/api/proyectos/${proyectoId}/firefly?desde=${desde}`, 4000);
  const pedido = editado ?? pedidoFirefly(que, { descripcion, texto, segundos }, formato);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(pedido);
      setCopiado(true);
    } catch {
      setError(t("noCopia"));
    }
  }
  async function poner(nombre: string) {
    setPoniendo(nombre);
    setError(null);
    setPuesta(false);
    try {
      await postJson(`/api/proyectos/${proyectoId}/firefly`, { escena, nombre, desde });
      setPuesta(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPoniendo(null);
    }
  }

  return (
    <div className="mt-3 space-y-3">
      <Pastillas nombre={`firefly-${escena}`} titulo={t("que")} valor={que} opciones={QUE_FIREFLY.map((q) => [q, t(`tipos.${q}`)])} elegir={(q) => { setQue(q); setEditado(null); setCopiado(false); }} />
      <label className="block space-y-1" htmlFor={`firefly-pedido-${escena}`}>
        <span className="etiqueta">{t("paso1")}</span>
        <textarea id={`firefly-pedido-${escena}`} className="campo min-h-24" value={pedido} onChange={(e) => { setEditado(e.target.value); setCopiado(false); }} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="boton boton-primario" onClick={() => void copiar()}>{copiado ? t("copiado") : t("copiar")}</button>
        <a className="boton" href={urlFirefly(que)} target="_blank" rel="noopener noreferrer">{t("abrir")}</a>
        {imagen && que !== "audio" && <a className="boton" href={imagen} download>{t("bajarImagen")}</a>}
      </div>
      <p className="text-xs text-tenue">{t("paso2")}{imagen && que !== "audio" && ` ${t("usarImagen")}`}</p>
      <div className="space-y-2" role="status">
        <p className="etiqueta">{t("paso3")}</p>
        {sinDescargas ? <Aviso tipo="alerta">{t("sinCarpeta")}</Aviso> : !datos?.descargas.length && <p className="text-xs text-tenue">{t("esperando")}</p>}
        <ul className="list-none space-y-2 p-0">
          {datos?.descargas.map((d) => (
            <li key={d.nombre} className="flex items-center gap-2 rounded-lg border border-borde p-2">
              <span className="min-w-0 flex-1 truncate" title={d.nombre}>{d.nombre}</span>
              <button type="button" className="boton shrink-0 py-1" disabled={ocupado || poniendo !== null} onClick={() => void poner(d.nombre)}>{poniendo === d.nombre ? t("poniendo") : t(d.tipo === "audio" ? "ponerSonido" : "poner", { numero })}</button>
            </li>
          ))}
        </ul>
        {puesta && <Aviso tipo="ok">{t("puesta", { numero })}</Aviso>}
        {error && <Aviso tipo="error">{error}</Aviso>}
      </div>
      <p className="text-xs text-tenue">{t("cuenta")}</p>
    </div>
  );
}

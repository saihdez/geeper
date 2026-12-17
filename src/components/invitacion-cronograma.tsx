"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ICONOS_MOMENTO, type IconoMomento, type Momento, type Tipo } from "@/lib/invitaciones/esquema";
import { Aviso, postJson } from "./comun";

export interface FilaMomento {
  hora: string;
  titulo: string;
  detalle: string;
  icono: IconoMomento | "";
}

const MAX = 12;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

export const filasDe = (m?: Momento[]): FilaMomento[] => (m ?? []).map((x) => ({ hora: x.hora, titulo: x.titulo, detalle: x.detalle ?? "", icono: x.icono ?? "" }));

/** Las filas completas (hora y título) como momentos; las a medias no se mandan. */
export function momentosDe(filas: FilaMomento[]): Momento[] | undefined {
  const m = filas
    .filter((f) => HORA.test(f.hora) && f.titulo.trim())
    .map((f) => ({ hora: f.hora, titulo: f.titulo.trim(), detalle: f.detalle.trim() || undefined, icono: f.icono || undefined }));
  return m.length ? m : undefined;
}

interface Contexto {
  tipo: Tipo;
  hora: string;
  duracionHoras: number;
  nombres: string;
  lugar: string;
}

/** «Itinerario del evento»: qué pasa a cada hora, con IA que lo propone o lo pule. */
export function EditorCronograma({ filas, cambiar, contexto }: { filas: FilaMomento[]; cambiar: (f: FilaMomento[]) => void; contexto: Contexto }) {
  const t = useTranslations("invitaciones.cronograma");
  const [pensando, setPensando] = useState<"sugerir" | "mejorar" | null>(null);
  const [nota, setNota] = useState<{ tipo: "info" | "alerta"; texto: string } | null>(null);
  const [antes, setAntes] = useState<FilaMomento[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const poner = (i: number, c: Partial<FilaMomento>) => cambiar(filas.map((f, j) => (j === i ? { ...f, ...c } : f)));
  const mover = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= filas.length) return;
    const n = [...filas];
    [n[i], n[j]] = [n[j]!, n[i]!];
    cambiar(n);
  };
  const agregar = () => {
    const ultima = filas[filas.length - 1]?.hora;
    // La siguiente, una hora después de la última (o a la hora del evento).
    const base = ultima && HORA.test(ultima) ? ultima : contexto.hora;
    const min = (Number(base.slice(0, 2)) * 60 + Number(base.slice(3)) + (ultima ? 60 : 0)) % 1440;
    cambiar([...filas, { hora: `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`, titulo: "", detalle: "", icono: "" }]);
  };

  async function conIa(modo: "sugerir" | "mejorar") {
    setPensando(modo);
    setError(null);
    setNota(null);
    try {
      const r = await postJson<{ cronograma: Momento[]; conIa: boolean; nota?: string; aviso?: string }>("/api/invitaciones/cronograma", {
        modo, ...contexto, lugar: contexto.lugar.trim() || undefined, momentos: momentosDe(filas) ?? [],
      });
      setAntes(filas);
      cambiar(filasDe(r.cronograma));
      if (r.aviso) setNota({ tipo: "alerta", texto: r.aviso });
      else if (r.nota) setNota({ tipo: "info", texto: r.nota });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(null);
    }
  }

  const completas = momentosDe(filas)?.length ?? 0;
  return (
    <div className="space-y-3">
      <p className="text-sm text-tenue">{t("explica")}</p>
      {filas.length > 0 && (
        <ol className="space-y-2">
          {filas.map((f, i) => (
            <li key={i} className="tarjeta space-y-2 p-3">
              <div className="grid grid-cols-[7.5rem_1fr] gap-2">
                <input type="time" aria-label={t("hora")} className="campo" value={f.hora} onChange={(e) => poner(i, { hora: e.target.value })} />
                <input aria-label={t("titulo")} className="campo" maxLength={60} value={f.titulo} placeholder={t("tituloEjemplo")} onChange={(e) => poner(i, { titulo: e.target.value })} />
              </div>
              <div className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[13rem_1fr_auto]">
                <select aria-label={t("icono")} className="campo" value={f.icono} onChange={(e) => poner(i, { icono: e.target.value as FilaMomento["icono"] })}>
                  <option value="">{t("iconoSolo")}</option>
                  {ICONOS_MOMENTO.map((k) => <option key={k} value={k}>{t(`iconos.${k}`)}</option>)}
                </select>
                <input aria-label={t("detalle")} className="campo order-last col-span-2 sm:order-none sm:col-span-1" maxLength={140} value={f.detalle} placeholder={t("detalleEjemplo")} onChange={(e) => poner(i, { detalle: e.target.value })} />
                <div className="flex gap-1">
                  <button type="button" className="boton px-3" aria-label={t("subir")} disabled={i === 0} onClick={() => mover(i, -1)}>↑</button>
                  <button type="button" className="boton px-3" aria-label={t("bajar")} disabled={i === filas.length - 1} onClick={() => mover(i, 1)}>↓</button>
                  <button type="button" className="boton px-3" aria-label={t("quitar")} onClick={() => cambiar(filas.filter((_, j) => j !== i))}>✕</button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" disabled={filas.length >= MAX} onClick={agregar}>{t("agregar")}</button>
        <button type="button" className="boton boton-primario" disabled={!!pensando || filas.length >= MAX} onClick={() => conIa("sugerir")}>
          {pensando === "sugerir" ? t("pensando") : completas ? t("completar") : t("sugerir")}
        </button>
        {completas > 0 && (
          <button type="button" className="boton" disabled={!!pensando} onClick={() => conIa("mejorar")}>{pensando === "mejorar" ? t("pensando") : t("mejorar")}</button>
        )}
        {antes && !pensando && (
          <button type="button" className="text-sm text-tenue underline" onClick={() => { cambiar(antes); setAntes(null); setNota(null); }}>{t("deshacer")}</button>
        )}
      </div>
      <p className="text-xs text-tenue">{t("iaExplica")}</p>
      {nota && <Aviso tipo={nota.tipo}>{nota.texto}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

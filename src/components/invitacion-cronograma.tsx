"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { ICONOS_MOMENTO, type IconoMomento, type Momento, type Tipo } from "@/lib/invitaciones/esquema";
import { Aviso, postJson } from "./comun";
import { usePaginado } from "./ventanas";

export interface FilaMomento {
  hora: string;
  titulo: string;
  detalle: string;
  icono: IconoMomento | "";
}

const MAX = 16;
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
export function EditorCronograma({ filas, cambiar, contexto, alCambiarHora, formato, alCambiarFormato }: {
  filas: FilaMomento[];
  cambiar: (f: FilaMomento[]) => void;
  contexto: Contexto;
  alCambiarHora?: (hora: string) => void;
  /** Cómo ven las horas los invitados: «12» → 4:00 p.m., «24» → 16:00. */
  formato: "12" | "24";
  alCambiarFormato: (f: "12" | "24") => void;
}) {
  const t = useTranslations("invitaciones.cronograma");
  const [pensando, setPensando] = useState<"sugerir" | "mejorar" | "texto" | "texto-sin-ia" | null>(null);
  const [pegando, setPegando] = useState(false);
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState<{ tipo: "info" | "alerta"; texto: string } | null>(null);
  const [antes, setAntes] = useState<FilaMomento[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Los lugares y no las filas: al editar hace falta saber cuál es en la lista entera.
  const { pagina, botones, irA } = usePaginado(filas.map((_, i) => i), [5, 4]);
  // En el teléfono cada momento es una línea y el ícono, el detalle y el orden se abren de a uno.
  const [abierta, setAbierta] = useState<number | null>(null);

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
    irA(Infinity);
  };

  async function conIa(modo: "sugerir" | "mejorar" | "texto", sinIa = false) {
    setPensando(sinIa ? "texto-sin-ia" : modo);
    setError(null);
    setNota(null);
    try {
      const r = await postJson<{ cronograma: Momento[]; conIa: boolean; nota?: string; aviso?: string }>("/api/invitaciones/cronograma", {
        modo, ...contexto, lugar: contexto.lugar.trim() || undefined, momentos: momentosDe(filas) ?? [],
        texto: modo === "texto" ? texto : undefined, sinIa,
      });
      setAntes(filas);
      cambiar(filasDe(r.cronograma));
      if (modo === "texto") {
        setPegando(false);
        setTexto("");
      }
      if (sinIa) return;
      if (r.aviso) setNota({ tipo: "alerta", texto: r.aviso });
      else if (r.nota) setNota({ tipo: "info", texto: r.nota });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(null);
    }
  }

  const completas = momentosDe(filas)?.length ?? 0;
  // El itinerario empieza lejos de la hora del evento (p. ej. la invitación dice 4:00 a. m. y el primer momento es 4:00 p. m.).
  const primera = momentosDe(filas)?.[0]?.hora;
  const aMin = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
  const lejos = primera && HORA.test(contexto.hora) ? Math.min(Math.abs(aMin(primera) - aMin(contexto.hora)), 1440 - Math.abs(aMin(primera) - aMin(contexto.hora))) >= 180 : false;

  function pegarCronograma() {
    return (
      pegando && (
        <div className="space-y-2">
          <textarea aria-label={t("pegarTexto")} className="campo min-h-48 font-mono text-xs" maxLength={6000} value={texto} placeholder={t("pegarEjemplo")} onChange={(e) => setTexto(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton boton-primario" disabled={!!pensando || texto.trim().length < 6} onClick={() => conIa("texto")}>{pensando === "texto" ? t("pensando") : t("pasarConIa")}</button>
            <button type="button" className="boton" disabled={!!pensando || texto.trim().length < 6} onClick={() => conIa("texto", true)}>{pensando === "texto-sin-ia" ? t("pensando") : t("pasarSinIa")}</button>
            <button type="button" className="boton" disabled={!!pensando} onClick={() => setPegando(false)}>{t("cancelar")}</button>
          </div>
          <p className="text-xs text-tenue">{t("pegarExplica")}</p>
        </div>
      )
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      <p className={`text-sm text-tenue ${filas.length ? "max-lg:hidden" : ""}`}>{t("explica")}</p>
      <fieldset className="flex flex-wrap items-center gap-2 text-sm">
        <legend className="sr-only">{t("formato")}</legend>
        <span className="text-tenue max-sm:hidden" aria-hidden>{t("formato")}</span>
        {(["12", "24"] as const).map((f) => (
          <label key={f} className={`cursor-pointer rounded-full border px-3 py-1 ${formato === f ? "border-cyan-600 bg-cyan-950/50" : "border-borde text-tenue"}`}>
            <input type="radio" name="crono-formato" className="sr-only" checked={formato === f} onChange={() => alCambiarFormato(f)} />
            {t(f === "12" ? "formato12" : "formato24")}
          </label>
        ))}
      </fieldset>
      {lejos && primera && (
        <Aviso tipo="alerta">
          {t("horaLejos", { evento: contexto.hora, primera })}{" "}
          {alCambiarHora && <button type="button" className="underline" onClick={() => alCambiarHora(primera)}>{t("usarHora", { primera })}</button>}
        </Aviso>
      )}
      {pegarCronograma()}
      {filas.length > 0 && (
        <ol className="space-y-2">
          {pagina.map((i) => ({ f: filas[i]!, i })).map(({ f, i }) => (
            <li key={i} className="tarjeta grid gap-2 p-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="grid grid-cols-[7.5rem_minmax(0,1fr)_auto] gap-2 sm:grid-cols-[7.5rem_1fr]">
                <input type="time" aria-label={t("hora")} className="campo" value={f.hora} onChange={(e) => poner(i, { hora: e.target.value })} />
                <input aria-label={t("titulo")} className="campo" maxLength={60} value={f.titulo} placeholder={t("tituloEjemplo")} onChange={(e) => poner(i, { titulo: e.target.value })} />
                <button type="button" className="boton px-3 sm:hidden!" aria-expanded={abierta === i} aria-label={t("masDe", { titulo: f.titulo || f.hora })} onClick={() => setAbierta(abierta === i ? null : i)}>⋯</button>
              </div>
              <div className={`grid grid-cols-[1fr_auto] gap-2 ${abierta === i ? "" : "max-sm:hidden"} sm:grid-cols-[13rem_1fr_auto]`}>
                <select aria-label={t("icono")} className="campo" value={f.icono} onChange={(e) => poner(i, { icono: e.target.value as FilaMomento["icono"] })}>
                  <option value="">{t("iconoSolo")}</option>
                  {ICONOS_MOMENTO.map((k) => <option key={k} value={k}>{t(`iconos.${k}`)}</option>)}
                </select>
                <textarea aria-label={t("detalle")} className="campo order-last col-span-2 resize-y sm:order-none sm:col-span-1" rows={f.detalle.length > 70 ? 3 : 1} maxLength={240} value={f.detalle} placeholder={t("detalleEjemplo")} onChange={(e) => poner(i, { detalle: e.target.value })} />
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
      {botones}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="boton" disabled={filas.length >= MAX} onClick={agregar}>{t("agregar")}</button>
        {!pegando && <button type="button" className="boton" onClick={() => setPegando(true)}>{t("pegar")}</button>}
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
      <p className={`text-xs text-tenue ${filas.length ? "max-lg:hidden" : ""}`}>{t("iaExplica")}</p>
      {nota && <Aviso tipo={nota.tipo}>{nota.texto}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

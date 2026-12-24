"use client";
/** Los controles de cómo se publica: los usan Cuentas (lo de siempre de cada cuenta) y «Publicar en redes» (un video). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CATEGORIAS_YOUTUBE, INTERRUPTORES, PRIVACIDADES_RED, privacidadEfectiva, type OpcionesPublicar } from "@/servicios/redes/opciones";
import type { IdRed, Privacidad } from "@/servicios/redes/tipos";
import { Interruptor } from "./media-piezas";

type Cambiar = (c: Partial<OpcionesPublicar>) => void;
interface RedOpciones { id: string; nombre: string; privacidades: string[]; enPrueba?: boolean }

export function SelectorPrivacidad({ id, red, valor, cambiar, ocupado }: { id: string; red: RedOpciones; valor: Privacidad | null; cambiar: (p: Privacidad) => void; ocupado?: boolean }) {
  const t = useTranslations("ajustes.opcionesPublicar");
  const admitidas = red.privacidades as Privacidad[];
  return (
    <select id={id} className="campo min-w-0 flex-1 py-1" disabled={ocupado} value={privacidadEfectiva({ privacidad: valor }, admitidas)} onChange={(e) => cambiar(e.target.value as Privacidad)}>
      {(PRIVACIDADES_RED[red.id as IdRed] ?? admitidas).map((p) => (
        <option key={p} value={p} disabled={!admitidas.includes(p)}>{admitidas.includes(p) ? (p === "borrador" && red.id === "instagram" ? t("quien.enGeeper") : t(`quien.${p}`)) : t("todaviaNo", { opcion: t(`quien.${p}`) })}</option>
      ))}
    </select>
  );
}

/** Lo que hay que saber de la privacidad en esa red, si hay algo. */
export function NotaPrivacidad({ red, valor }: { red: RedOpciones; valor: Privacidad | null }) {
  const t = useTranslations("ajustes.opcionesPublicar.nota");
  const p = privacidadEfectiva({ privacidad: valor }, red.privacidades as Privacidad[]);
  if (red.id === "youtube" && red.enPrueba && p !== "privado") return <p className="text-xs text-amber-300">{t("youtube")}</p>;
  if (red.id === "tiktok" && p === "borrador") return <p className="text-xs text-tenue">{t("tiktok")}</p>;
  if (red.id === "instagram") return <p className="text-xs text-tenue">{p === "borrador" ? t("instagramBorrador") : t("instagram")}</p>;
  if (red.id === "facebook" && p === "borrador") return <p className="text-xs text-tenue">{t("facebook")}</p>;
  return null;
}

/** Un texto que se guarda al salir del campo, no en cada letra. */
export function Texto({ id, etiqueta, ayuda, valor, max, ejemplo, largo, cambiar }: { id: string; etiqueta: string; ayuda?: string; valor: string; max: number; ejemplo?: string; largo?: boolean; cambiar: (v: string) => void }) {
  const [v, setV] = useState(valor);
  const [previo, setPrevio] = useState(valor);
  if (previo !== valor) { setPrevio(valor); setV(valor); }
  const props = { id, className: "campo", value: v, maxLength: max, placeholder: ejemplo, onBlur: () => { if (v !== valor) cambiar(v); } };
  return (
    <div>
      <label className="etiqueta" htmlFor={id}>{etiqueta}</label>
      {largo ? <textarea {...props} rows={2} onChange={(e) => setV(e.target.value)} /> : <input {...props} onChange={(e) => setV(e.target.value)} />}
      {ayuda && <p className="mt-1 text-xs text-tenue">{ayuda}</p>}
    </div>
  );
}

/** Todo menos la privacidad. `conPie`: el texto fijo sólo se edita en Cuentas (en un video ya está en la descripción). */
export function OpcionesRed({ pre, red, valor, cambiar, conPie }: { pre: string; red: RedOpciones; valor: OpcionesPublicar; cambiar: Cambiar; conPie?: boolean }) {
  const t = useTranslations("ajustes.opcionesPublicar");
  const id = red.id as IdRed;
  // En borrador, TikTok no recibe opciones: se eligen en su app al terminar de publicar.
  const enSuApp = id === "tiktok" && privacidadEfectiva(valor, red.privacidades as Privacidad[]) === "borrador";
  return (
    <div className="space-y-3">
      {conPie && <Texto id={`${pre}-pie`} etiqueta={t("pie")} ayuda={t("pieAyuda")} valor={valor.pie} max={500} ejemplo={t("pieEjemplo")} largo cambiar={(pie) => cambiar({ pie })} />}
      {enSuApp ? <p className="text-xs text-tenue">{t("enSuApp")}</p> : (INTERRUPTORES[id] ?? []).map((k) => (
        <div key={k} className="flex items-center gap-3">
          <div className="min-w-0 flex-1 text-sm">{t(`si.${k}`)}{t.has(`ayuda.${k}` as never) && <span className="block text-xs text-tenue">{t(`ayuda.${k}` as never)}</span>}</div>
          <Interruptor etiqueta={t(`si.${k}`)} activo={valor[k]} cambiar={(v) => cambiar({ [k]: v })} />
        </div>
      ))}
      {id === "youtube" && (
        <>
          <div>
            <label className="etiqueta" htmlFor={`${pre}-cat`}>{t("categoria")}</label>
            <select id={`${pre}-cat`} className="campo" value={valor.categoria} onChange={(e) => cambiar({ categoria: e.target.value })}>
              {CATEGORIAS_YOUTUBE.map((c) => <option key={c} value={c}>{t(`categorias.c${c}`)}</option>)}
            </select>
          </div>
          <Texto id={`${pre}-etq`} etiqueta={t("etiquetas")} valor={valor.etiquetas} max={400} ejemplo={t("etiquetasEjemplo")} cambiar={(etiquetas) => cambiar({ etiquetas })} />
        </>
      )}
      {id === "instagram" && (
        <>
          <Texto id={`${pre}-col`} etiqueta={t("colaboradores")} ayuda={t("colaboradoresAyuda")} valor={valor.colaboradores} max={120} ejemplo="@usuario1, @usuario2" cambiar={(colaboradores) => cambiar({ colaboradores })} />
          <Texto id={`${pre}-seg`} etiqueta={t("portada")} ayuda={t("portadaAyuda")} valor={String(valor.portadaSegundo)} max={5} cambiar={(v) => cambiar({ portadaSegundo: Math.min(600, Math.max(0, Number(v.replace(",", ".")) || 0)) })} />
        </>
      )}
    </div>
  );
}

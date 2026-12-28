"use client";
/** Todo lo que el asistente sabe hacer, en tarjetas: tocar una arma el paso y pregunta lo que falte (src/lib/manos.ts). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { useFraseServidor } from "@/i18n/textos";
import { Aviso, Cargando, useSondeo } from "./comun";

interface Habilidad { id: string; titulo: string; que: string; tarjeta: boolean; usaProyecto: boolean }
export const GRUPOS = {
  videos: ["video", "clips", "ideas", "oneshot", "producto", "modelo", "avatar"],
  imagenes: ["imagen", "tablero", "escena3d"],
  audio: ["audio", "voz"],
  negocio: ["web", "campana", "pagina", "clientes", "cuenta", "gente", "invitacion", "negocio", "estilo"],
  programas: ["app", "programa", "shady", "juego"],
} as const;
type Grupo = keyof typeof GRUPOS;

export function Habilidades({ hayVideo, ocupado, elegir, volver }: { hayVideo: boolean; ocupado: boolean; elegir: (id: string) => void; volver: () => void }) {
  const t = useTranslations("asistente");
  const fr = useFraseServidor();
  const [grupo, setGrupo] = useState<Grupo>("videos");
  const { datos, error } = useSondeo<{ habilidades: Habilidad[] }>("/api/asistente/manos", 600_000);
  const lista = datos?.habilidades.filter((h) => (GRUPOS[grupo] as readonly string[]).includes(h.id.split(".")[0]!) && (hayVideo || !h.usaProyecto)) ?? [];
  return (
    <div className="space-y-3">
      <button type="button" className="text-sm text-enlace" onClick={volver}>← {t("habilidades.volver")}</button>
      <div role="group" aria-label={t("habilidades.titulo")} className="flex flex-wrap gap-1.5">
        {(Object.keys(GRUPOS) as Grupo[]).map((g) => <button key={g} type="button" aria-pressed={grupo === g} onClick={() => setGrupo(g)} className={`pastilla-sutil ${grupo === g ? "bg-white/15 text-white" : ""}`}>{t(`habilidades.grupos.${g}`)}</button>)}
      </div>
      {error && !datos ? <Aviso tipo="error">{error}</Aviso> : !datos && <Cargando>{t("habilidades.cargando")}</Cargando>}
      <ul className="list-none space-y-2 p-0">
        {lista.map((h) => (
          <li key={h.id}>
            <button type="button" disabled={ocupado} onClick={() => elegir(h.id)} className="block w-full rounded-xl border border-borde bg-black/20 px-3 py-2 text-left text-sm hover:bg-sky-900/40 disabled:opacity-50">
              <span className="font-medium">{fr(h.titulo)}</span>
              <span className="mt-0.5 block text-xs text-tenue">{fr(h.que)}{h.tarjeta && ` ${t("habilidades.tarjeta")}`}</span>
            </button>
          </li>
        ))}
      </ul>
      {!hayVideo && grupo === "videos" && <p className="text-xs text-tenue">{t("habilidades.conVideo")}</p>}
    </div>
  );
}

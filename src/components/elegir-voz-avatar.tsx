"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { archivo, pedir, useSondeo } from "./comun";
import { TusVoces } from "./tus-voces";

export interface VozElegida { motor: "kokoro" | "voxcpm"; voz: string; nombre: string }
interface Voces { kokoro: { voz: string; nombre: string; detalle: string }[] }

/** Botón ▶ que prepara la muestra la primera vez (las de Kokoro se generan en unos segundos). */
function Escuchar({ ruta, kokoro, nombre }: { ruta?: string; kokoro?: string; nombre: string }) {
  const t = useTranslations("voces.elegirVozAvatar");
  const [src, setSrc] = useState<string | null>(ruta ? archivo(ruta) : null);
  const [cargando, setCargando] = useState(false);
  if (src) return <audio controls autoPlay={!ruta} preload="none" src={src} className="h-8 w-full max-w-56" aria-label={t("muestraDe", { nombre })} />;
  return (
    <button type="button" className="boton text-xs" disabled={cargando} onClick={() => {
      setCargando(true);
      pedir<{ ruta: string }>(`/api/voces/muestra?kokoro=${kokoro}`).then((r) => setSrc(archivo(r.ruta))).catch(() => setCargando(false));
    }}>{cargando ? t("preparando") : t("escuchar")}</button>
  );
}

/**
 * La voz del avatar, elegida escuchándola: las de siempre (Kokoro) y «Tus voces» (tus-voces.tsx), las mismas
 * que se usan en «Crear audio»: ahí se crean, se editan o se quitan.
 */
export function ElegirVozAvatar({ valor, cambiar, idioma = "es", nombreAvatar = "" }: { valor: VozElegida | null; cambiar: (v: VozElegida) => void; idioma?: string; nombreAvatar?: string }) {
  const t = useTranslations("voces.elegirVozAvatar");
  const { datos } = useSondeo<Voces>(`/api/voces?idioma=${encodeURIComponent(idioma)}`, 120_000);
  if (!datos) return <p className="text-xs text-tenue">{t("cargando")}</p>;
  return (
    <div className="space-y-2">
      <div className="rejilla-tarjetas gap-2 [--min-tarjeta:16rem]" role="radiogroup" aria-label={t("vozDelAvatar")}>
        {datos.kokoro.map((k) => {
          const elegida = valor?.motor === "kokoro" && valor.voz === k.voz;
          return (
            <div key={`kokoro:${k.voz}`} className={`flex flex-wrap items-center gap-2 rounded-lg border p-2 ${elegida ? "border-cyan-500 bg-cyan-950/30" : "border-borde"}`}>
              <label className="flex min-w-40 flex-1 cursor-pointer items-start gap-2">
                <input type="radio" className="mt-1" checked={elegida} onChange={() => cambiar({ motor: "kokoro", voz: k.voz, nombre: k.nombre })} />
                <span><span className="block text-sm">{k.nombre}</span><span className="block text-xs text-tenue">{k.detalle}</span></span>
              </label>
              <Escuchar kokoro={k.voz} nombre={k.nombre} />
            </div>
          );
        })}
      </div>
      <TusVoces idioma={idioma} elegida={valor?.motor === "voxcpm" ? valor.voz : null} nombreSugerido={nombreAvatar.trim() ? t("vozDe", { nombre: nombreAvatar.trim() }) : ""}
        elegir={(v) => cambiar({ motor: "voxcpm", voz: v.id, nombre: v.nombre })} />
    </div>
  );
}

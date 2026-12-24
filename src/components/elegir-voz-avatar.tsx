"use client";
import { useTranslations } from "next-intl";
import type { MotorVoz, OpcionVoz } from "@/lib/audio-opciones";
import { Aviso, useSondeo } from "./comun";
import { ListaVoces, useGruposDeVoces, useMuestras } from "./selector-voz";
import { TusVoces } from "./tus-voces";

export interface VozElegida { motor: MotorVoz; voz: string; nombre: string }

/**
 * La voz del avatar, elegida escuchándola: las mismas de «Música y voz» (rápidas, de estudio y «Tus voces»).
 * Las tuyas también se crean, se editan o se quitan aquí.
 */
export function ElegirVozAvatar({ valor, cambiar, nombreAvatar = "" }: { valor: VozElegida | null; cambiar: (v: VozElegida) => void; nombreAvatar?: string }) {
  const t = useTranslations("voces.elegirVozAvatar");
  const { datos, error, recargar } = useSondeo<{ voces: OpcionVoz[] }>("/api/audio", 120_000, undefined, { recordar: true });
  const muestras = useMuestras();
  // Las tuyas van abajo, con sus botones de editar y quitar.
  const grupos = useGruposDeVoces(datos?.voces).filter((g) => g.clave !== "tuyas");
  return (
    <div className="space-y-3">
      <p className="text-xs text-tenue">{t("ayuda")}</p>
      <TusVoces elegida={valor?.motor === "voxcpm" ? valor.voz : null} nombreSugerido={nombreAvatar.trim() ? t("vozDe", { nombre: nombreAvatar.trim() }) : ""}
        elegir={(v) => cambiar({ motor: "voxcpm", voz: v.id, nombre: v.nombre })} />
      {muestras.error && <Aviso tipo="error">{muestras.error}</Aviso>}
      {!datos && (error ? <Aviso tipo="error">{t("error")}</Aviso> : <p className="text-xs text-tenue">{t("cargando")}</p>)}
      <div role="group" aria-label={t("vozDelAvatar")} className="text-sm">
        <ListaVoces grupos={grupos} elegida={valor ? `${valor.motor}:${valor.voz}` : undefined} muestras={muestras} alCrearMuestras={() => void recargar()}
          elegir={(v) => cambiar({ motor: v.motor, voz: v.id.slice(v.motor.length + 1), nombre: v.nombre })} />
      </div>
    </div>
  );
}

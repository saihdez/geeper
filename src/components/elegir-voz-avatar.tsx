"use client";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import type { MotorVoz, OpcionVoz } from "@/lib/audio-opciones";
import { Aviso, useSondeo } from "./comun";
import { ListaVoces, useGruposDeVoces, useMuestras, type GrupoVoces } from "./selector-voz";
import { TusVoces } from "./tus-voces";
import { GrupoVentanas, usePaginado } from "./ventanas";

export interface VozElegida { motor: MotorVoz; voz: string; nombre: string }

/**
 * La voz del avatar, elegida escuchándola: las mismas de «Música y voz» (rápidas, de estudio y «Tus voces»).
 * Las tuyas también se crean, se editan o se quitan aquí.
 */
export function ElegirVozAvatar({ valor, cambiar, nombreAvatar = "" }: { valor: VozElegida | null; cambiar: (v: VozElegida) => void; nombreAvatar?: string }) {
  const t = useTranslations("voces.elegirVozAvatar");
  const { datos, error, recargar } = useSondeo<{ voces: OpcionVoz[] }>("/api/audio", 120_000, undefined, { recordar: true });
  const muestras = useMuestras();
  const id = useId();
  const tIdioma = useTranslations("voces.crearAudio");
  // Un idioma a la vez: el de la voz que ya tiene o, si no, el primero (español).
  const elegida = valor ? `${valor.motor}:${valor.voz}` : undefined;
  const idiomas = [...new Set(datos?.voces.map((v) => v.idioma))];
  const [pedido, setPedido] = useState<string | null>(null);
  const idioma = pedido ?? datos?.voces.find((v) => v.id === elegida)?.idioma ?? idiomas[0];
  // Las tuyas van abajo, con sus botones de editar y quitar.
  const grupos = useGruposDeVoces(datos?.voces).filter((g) => g.clave !== "tuyas" && g.idioma === idioma);
  return (
    <div className="space-y-3">
      <p className="text-xs text-tenue">{t("ayuda")}</p>
      {muestras.error && <Aviso tipo="error">{muestras.error}</Aviso>}
      {!datos && (error ? <Aviso tipo="error">{t("error")}</Aviso> : <p className="text-xs text-tenue">{t("cargando")}</p>)}
      {idiomas.length > 1 && (
        <div className="flex gap-1.5 overflow-x-auto sm:flex-wrap" role="group" aria-label={t("idioma")}>
          {idiomas.map((i) => (
            <button key={i} type="button" className="opcion shrink-0 text-xs" aria-pressed={i === idioma} onClick={() => setPedido(i)}>
              {tIdioma.has(`idiomas.${i}` as "idiomas.es") ? tIdioma(`idiomas.${i}` as "idiomas.es") : i}
            </button>
          ))}
        </div>
      )}
      <GrupoVentanas key={datos ? "voces" : "cargando"} grupo={`voz-avatar-${id}`} etiqueta={t("vozDelAvatar")} arriba
        porDefecto={valor?.motor === "voxcpm" ? "tuyas" : grupos.find((g) => g.voces.some((v) => v.id === elegida))?.clave} items={[
          ...grupos.map((g) => ({ id: g.clave, titulo: t(g.clave === "rapidas" ? "rapidas" : "estudio"), contenido: (
            <VocesPorPagina key={g.idioma} grupo={g} elegida={elegida} muestras={muestras} alCrearMuestras={() => void recargar()}
              elegir={(v) => cambiar({ motor: v.motor, voz: v.id.slice(v.motor.length + 1), nombre: v.nombre })} />
          ) })),
          { id: "tuyas", titulo: t("tuyas"), contenido: (
            <TusVoces elegida={valor?.motor === "voxcpm" ? valor.voz : null} nombreSugerido={nombreAvatar.trim() ? t("vozDe", { nombre: nombreAvatar.trim() }) : ""}
              elegir={(v) => cambiar({ motor: "voxcpm", voz: v.id, nombre: v.nombre })} />
          ) },
        ]} />
    </div>
  );
}

function VocesPorPagina({ grupo, ...lista }: { grupo: GrupoVoces } & Omit<React.ComponentProps<typeof ListaVoces>, "grupos">) {
  const { pagina, botones } = usePaginado(grupo.voces, [7, 4]);
  return (
    <div className="space-y-2 text-sm">
      <ListaVoces grupos={[{ ...grupo, voces: pagina }]} {...lista} />
      {botones}
    </div>
  );
}

"use client";
/** El avatar en 3D: girarlo, elegir qué hace y llevárselo a otro programa. Si todavía no existe, pedirlo. */
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { MovimientoAvatar } from "@/lib/avatar3d-catalogo";
import { useExplicarError } from "@/i18n/textos";
import { Aviso, AvisoTarjeta, Barra, LineaFalta, faltanConGuardar, useGuardeAntes } from "./comun";
import { urlImagen } from "./estudio-comun";
import { AccionesModelo3d } from "./modelo-3d-acciones";
import { Visor3d } from "./visor3d";

export interface Modelo3dAvatar { token: string; movimientos: MovimientoAvatar[] }

export function Avatar3d({ nombre, retrato, modelo, trabajo, listo, ocupado, error, pedir }: {
  nombre: string;
  retrato: string;
  modelo?: Modelo3dAvatar;
  trabajo: { estado: string; etapa: string; progreso: number; error: string | null } | null;
  listo: boolean;
  ocupado: boolean;
  error: string | null;
  pedir: () => void;
}) {
  const t = useTranslations("voces.avatares.en3d");
  const explicar = useExplicarError();
  const [mueve, setMueve] = useState<MovimientoAvatar>("saludar");
  const guarde = useGuardeAntes();
  const falta = faltanConGuardar(guarde);
  const enMarcha = trabajo?.estado === "pendiente" || trabajo?.estado === "corriendo";
  const animacion = modelo?.movimientos.includes(mueve) ? mueve : modelo?.movimientos[0];

  const pie = enMarcha ? (
    <div className="space-y-1">
      <p className="text-sm" role="status">{trabajo.estado === "pendiente" ? t("enFila") : trabajo.etapa}</p>
      <Barra valor={trabajo.progreso} />
      <p className="text-xs text-tenue">{t("puedesCerrar")}</p>
    </div>
  ) : (
    <div className="space-y-2">
      {error ? <Aviso tipo="error">{error}</Aviso> : trabajo?.estado === "fallido" && <Aviso tipo="error">{trabajo.error ? explicar(trabajo.error).simple : t("fallo")}</Aviso>}
      <AvisoTarjeta g={guarde}>{t("tarda")}</AvisoTarjeta>
      <button type="button" className={`boton ${modelo ? "" : "boton-primario"}`} disabled={!listo || ocupado || falta.length > 0} aria-describedby={falta.length ? guarde.idFalta : undefined} onClick={pedir}>{t(modelo ? "otraVez" : "hacer")}</button>
      <LineaFalta id={guarde.idFalta} faltan={falta} />
    </div>
  );

  if (!modelo) return (
    <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element -- retrato local */}
      <img src={retrato} alt="" className="hidden aspect-[832/1216] w-full rounded-lg object-cover sm:block" />
      <div className="space-y-3">
        <p className="text-sm">{t("que", { nombre })}</p>
        <p className="text-xs text-tenue">{t("limites")}</p>
        {pie}
      </div>
    </div>
  );
  return (
    <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
      <Visor3d src={urlImagen(modelo.token)} nombre={nombre} foto={retrato} animacion={animacion} className="aspect-square max-h-[60dvh]" />
      <div className="space-y-4">
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">{t("queHace")}</legend>
          <div className="flex flex-wrap gap-1.5">
            {modelo.movimientos.map((m) => <button key={m} type="button" className="opcion text-xs" aria-pressed={animacion === m} onClick={() => setMueve(m)}>{t(`movimientos.${m}`)}</button>)}
          </div>
        </fieldset>
        <AccionesModelo3d token={modelo.token} />
        <p className="text-xs text-tenue">{t("limites")}</p>
        {pie}
      </div>
    </div>
  );
}

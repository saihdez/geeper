"use client";
import { useRef, useState } from "react";
import { transferirIdea, type PuenteIdea } from "./mejorar-video";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRouter, useSearchParams } from "next/navigation";
import { DesdeCarpeta } from "./desde-carpeta";
import { FormAccion } from "./form-accion";
import { FormDemo } from "./form-demo";
import { FormGrabacion } from "./form-grabacion";
import { FormNuevo } from "./form-nuevo";

/** Sus nombres: «nuevo.modos.<id>» en los mensajes. */
const MODOS = [{ id: "tema" }, { id: "grabacion" }, { id: "accion" }, { id: "web" }, { id: "carpeta" }] as const;

/** Página Nuevo: elegir de dónde sale el video. `?modo=grabacion`, `?modo=accion`, `?modo=web` o `?modo=carpeta` abren directo esa opción. */
export function Nuevo() {
  const router = useRouter();
  const t = useTranslations("nuevo");
  const pedido = useSearchParams().get("modo");
  const modo = MODOS.find((m) => m.id === pedido)?.id ?? "tema";
  const tema = useRef<PuenteIdea>(null);
  const accion = useRef<PuenteIdea>(null);
  const [ofrecerCambio, ofrecer] = useState(false);
  function intercambiar() {
    transferirIdea(tema.current, accion.current, true);
    ofrecer(false);
  }
  function elegir(id: (typeof MODOS)[number]["id"]) {
    if (id === modo) return;
    if (modo === "tema" && id === "accion") ofrecer(transferirIdea(tema.current, accion.current));
    else if (modo === "accion" && id === "tema") ofrecer(transferirIdea(accion.current, tema.current));
    else ofrecer(false);
    router.replace(id === "tema" ? "/nuevo" : `/nuevo?modo=${id}`, { scroll: false });
  }
  return (
    <div className="space-y-5 max-lg:space-y-3">
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <div className="grid gap-2">
        {/* El enlace a Clips va fuera del grupo de opciones (A11-09): no es una de ellas, lleva a otra página. */}
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-5" role="radiogroup" aria-label={t("deDonde")}
          onKeyDown={(e) => {
            // Flechas entre las opciones, como en cualquier grupo de opciones.
            const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
            if (!paso) return;
            e.preventDefault();
            const i = MODOS.findIndex((m) => m.id === modo);
            const sig = MODOS[(i + paso + MODOS.length) % MODOS.length]!;
            elegir(sig.id);
            (e.currentTarget.querySelector(`[data-modo="${sig.id}"]`) as HTMLElement | null)?.focus();
          }}>
          {MODOS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={modo === m.id} tabIndex={modo === m.id ? 0 : -1} data-modo={m.id}
              className="opcion-tarjeta p-3 max-sm:p-2 max-sm:pr-6"
              onClick={() => elegir(m.id)}>
              <span className="block text-sm font-medium">{t(`modos.${m.id}.titulo`)}</span>
              <span className="block text-xs text-tenue max-sm:hidden">{t(`modos.${m.id}.desc`)}</span>
            </button>
          ))}
        </div>
        <Link href="/clips" className="tarjeta p-3 hover:bg-white/5 max-sm:p-2">
          <span className="block text-sm font-medium">{t("videoLargo")}</span>
          <span className="block text-xs text-tenue max-sm:hidden">{t("videoLargoDesc")}</span>
        </Link>
      </div>
      {ofrecerCambio && <button className="boton" type="button" onClick={intercambiar}>{t("intercambiar")}</button>}
      {/* Quedan montados (UX-42): cambiar de tarjeta no borra lo que ya se escribió. */}
      <div hidden={modo !== "tema"}><FormNuevo puente={tema} /></div>
      <div hidden={modo !== "grabacion"}><FormGrabacion /></div>
      <div hidden={modo !== "accion"}><FormAccion puente={accion} /></div>
      <div hidden={modo !== "web"}><FormDemo /></div>
      {/* Éste sí se monta al elegirlo: mira las carpetas de la PC. */}
      {modo === "carpeta" && <DesdeCarpeta />}
    </div>
  );
}

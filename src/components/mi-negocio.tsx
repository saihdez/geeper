"use client";
/** El negocio en uso: su ficha y los 5 pasos, cada uno plegado y que se guarda solo. */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useTextoNegocio } from "@/i18n/ajustes";
import { avanceNegocio, pasosDe, siguientePaso, type PasoNegocio } from "@/lib/avance-negocio";
import { hoyIso, memoriaVacia, resumenNegocio, temasPropios } from "@/lib/memoria";
import type { Negocio } from "@/lib/negocios";
import { PRESETS } from "@/lib/presets";
import { ES_WEB, ruta } from "@/lib/web";
import { useEffect, useState } from "react";
import { useSondeo } from "./comun";
import { DatosNegocio } from "./datos-negocio";
import { PasoDiferencia } from "./paso-diferencia";
import { EstiloMarca } from "./estilo-marca";
import { EncabezadoSeccion, Insignia } from "./fila-marca";
import { PaginaMarca } from "./pagina-marca";
import { PasoVoz } from "./paso-voz";
import { RevisionPrecios } from "./revision-precios";
import { useMemoria } from "./use-memoria";

/** Tres salidas ya rellenas con lo del negocio. */
function PasoCrear({ tema, personal }: { tema?: string; personal: boolean }) {
  const t = useTranslations("ajustes.miNegocio");
  const { datos } = useSondeo<{ proyectos: { id: string; nombre: string; renders: { estado: string }[] }[] }>("/api/proyectos", 60_000);
  const listo = datos?.proyectos.find((p) => p.renders[0]?.estado === "aprobado");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a className="boton boton-primario" href={ruta(tema ? `/nuevo?negocio=1&tema=${encodeURIComponent(tema)}` : "/nuevo?negocio=1")}>{t("crearVideo")}</a>
      {!personal && <a className="boton" href={ruta("/anuncios/nueva")}>{t("campana")}</a>}
      {personal ? null : listo ? (
        <a className="boton" href={ruta(`/proyectos/${listo.id}`)}>{t("mensajes")}</a>
      ) : (
        <span className="text-xs text-tenue">{t("mensajesCuando")}</span>
      )}
    </div>
  );
}

export function MiNegocio({ negocio, alEditar }: { negocio: Negocio; alEditar: () => void }) {
  const t = useTranslations("ajustes.miNegocio");
  const texto = useTextoNegocio();
  const { datos } = useMemoria();
  const memoria = datos?.negocio?.id === negocio.id ? datos.memoria : memoriaVacia();
  const listos = avanceNegocio(negocio, memoria);
  const sigue = siguientePaso(listos);
  const [copiado, setCopiado] = useState<string | null>(null);
  // Se llega con «#paso-…» desde otras pantallas: ese paso se abre solo.
  useEffect(() => {
    const paso = window.location.hash.startsWith("#paso-") ? document.getElementById(window.location.hash.slice(1)) : null;
    if (paso instanceof HTMLDetailsElement) {
      paso.open = true;
      paso.scrollIntoView();
    }
  }, []);
  async function copiar() {
    const texto = resumenNegocio({ nombre: negocio.nombre, tipo: PRESETS[negocio.preset].nombre, enlace: negocio.enlace === "-" ? undefined : negocio.enlace, ciudad: negocio.ciudad }, memoria, hoyIso());
    await navigator.clipboard.writeText(texto).then(() => setCopiado(t("copiado")), () => setCopiado(t("noCopio")));
  }
  // En la web los datos viven en la PC: sólo se muestran los pasos que no dependen de ella.
  const personal = negocio.preset === "personal";
  const pasos = pasosDe(negocio.preset).filter((p) => !ES_WEB || p.id === "negocio" || p.id === "crear");
  const contenido: Record<PasoNegocio, React.ReactNode> = {
    negocio: (
      <>
        <p className="break-words text-sm">{texto.preset(negocio.preset)}{negocio.enlace !== "-" ? ` · ${negocio.enlace}` : ""}{negocio.ciudad ? ` · ${negocio.ciudad}` : ""}</p>
        <button type="button" className="boton" onClick={alEditar}>{t("cambiar")}</button>
        {!personal && <PaginaMarca negocio={negocio} />}
        <DatosNegocio />
        {!personal && <RevisionPrecios />}
      </>
    ),
    imagen: <EstiloMarca key={negocio.id} negocio={negocio} />,
    voz: <PasoVoz key={negocio.id} negocio={negocio.id} />,
    diferencia: <PasoDiferencia key={negocio.id} negocio={negocio.id} />,
    crear: <PasoCrear personal={negocio.preset === "personal"} tema={temasPropios(memoria.diferencia)[0] ?? PRESETS[negocio.preset].temas[0]} />,
  };
  return (
    <section className="space-y-3">
      <EncabezadoSeccion titulo={negocio.nombre} texto={t("avance", { n: pasos.filter((p) => listos[p.id]).length, total: pasos.length })}>
        {!ES_WEB && <button type="button" className="boton" onClick={() => void copiar()}>{copiado ?? t("copiar")}</button>}
        {!personal && <Link className="boton" href={`/negocios/marketing?negocio=${negocio.id}`}>{t("marketing")}</Link>}
        {!personal && <Link className="boton" href={`/negocios/marketing?negocio=${negocio.id}&traer=1`}>{t("catalogo")}</Link>}
      </EncabezadoSeccion>
      <ol className="space-y-2">
        {pasos.map((p, i) => (
          <li key={p.id}>
            <details className="tarjeta group scroll-mt-20 p-3" id={`paso-${p.id}`}>
              <summary className="flex cursor-pointer list-none items-center gap-3 [&::-webkit-details-marker]:hidden">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[rgb(var(--tinta)/.08)] text-sm font-semibold text-tenue" aria-hidden="true">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{texto.paso(p.id).nombre}</span>
                  <span className="block text-xs text-tenue">{texto.paso(p.id).para}</span>
                </span>
                {sigue === p.id ? <Insignia tono="acento">{t("sigue")}</Insignia> : <Insignia tono={listos[p.id] ? "listo" : "falta"}>{listos[p.id] ? t("listo") : t("falta")}</Insignia>}
                <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-tenue transition-transform duration-150 ease-[var(--ease-out)] group-open:rotate-90 motion-reduce:transition-none" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>
              </summary>
              <div className="mt-3 space-y-3 border-t border-borde pt-3">{contenido[p.id]}</div>
            </details>
          </li>
        ))}
      </ol>
    </section>
  );
}

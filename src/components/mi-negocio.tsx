"use client";
/** El negocio en uso: su ficha y los 5 pasos, cada uno plegado y que se guarda solo. */
import { useTranslations } from "next-intl";
import { useTextoNegocio } from "@/i18n/ajustes";
import { avanceNegocio, PASOS_NEGOCIO, siguientePaso, type PasoNegocio } from "@/lib/avance-negocio";
import { hoyIso, memoriaVacia, resumenNegocio, temasPropios } from "@/lib/memoria";
import type { Negocio } from "@/lib/negocios";
import { PRESETS } from "@/lib/presets";
import { ES_WEB, ruta } from "@/lib/web";
import { useEffect, useState } from "react";
import { archivo, useSondeo } from "./comun";
import { DatosNegocio } from "./datos-negocio";
import { PasoDiferencia } from "./paso-diferencia";
import { EstiloMarca } from "./estilo-marca";
import { PasoVoz } from "./paso-voz";
import { useMemoria } from "./use-memoria";

/** Tres salidas ya rellenas con lo del negocio. */
function PasoCrear({ tema }: { tema?: string }) {
  const t = useTranslations("ajustes.miNegocio");
  const { datos } = useSondeo<{ proyectos: { id: string; nombre: string; renders: { estado: string }[] }[] }>("/api/proyectos", 60_000);
  const listo = datos?.proyectos.find((p) => p.renders[0]?.estado === "aprobado");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a className="boton boton-primario" href={ruta(tema ? `/nuevo?tema=${encodeURIComponent(tema)}` : "/nuevo")}>{t("crearVideo")}</a>
      <a className="boton" href={ruta("/anuncios/nueva")}>{t("campana")}</a>
      {listo ? (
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
  const pasos = PASOS_NEGOCIO.filter((p) => !ES_WEB || p.id === "negocio" || p.id === "crear");
  const contenido: Record<PasoNegocio, React.ReactNode> = {
    negocio: (
      <>
        <p className="break-words text-sm">{texto.preset(negocio.preset)}{negocio.enlace !== "-" ? ` · ${negocio.enlace}` : ""}{negocio.ciudad ? ` · ${negocio.ciudad}` : ""}</p>
        <button type="button" className="boton" onClick={alEditar}>{t("cambiar")}</button>
        <DatosNegocio />
      </>
    ),
    imagen: <EstiloMarca key={negocio.id} negocio={negocio} />,
    voz: <PasoVoz key={negocio.id} negocio={negocio.id} />,
    diferencia: <PasoDiferencia key={negocio.id} negocio={negocio.id} />,
    crear: <PasoCrear tema={temasPropios(memoria.diferencia)[0] ?? PRESETS[negocio.preset].temas[0]} />,
  };
  return (
    <div className="space-y-3">
      <div className="tarjeta flex flex-wrap items-center gap-3 border-sky-700 p-4">
        {negocio.logo && !ES_WEB && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={archivo(negocio.logo)} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white/5 object-contain" />
        )}
        <div className="min-w-0 flex-1 basis-48">
          <h2 className="break-words text-lg font-semibold">{negocio.nombre}</h2>
          <p className="text-sm text-tenue">{t("enUso", { n: pasos.filter((p) => listos[p.id]).length, total: pasos.length })}</p>
        </div>
        {!ES_WEB && (
          <button type="button" className="boton py-1 text-xs" onClick={() => void copiar()}>{copiado ?? t("copiar")}</button>
        )}
        {[negocio.colores?.principal, negocio.colores?.secundario].map((c, i) => c && <span key={i} className="h-6 w-6 shrink-0 rounded-full border border-borde" style={{ background: c }} aria-hidden="true" />)}
      </div>
      <ol className="space-y-2">
        {pasos.map((p, i) => (
          <li key={p.id}>
            <details className="tarjeta p-4" id={`paso-${p.id}`}>
              <summary className="cursor-pointer">
                <span className="font-medium">{i + 1}. {texto.paso(p.id).nombre}</span>
                <span className={`ml-2 text-xs ${listos[p.id] ? "text-emerald-300" : "text-amber-300"}`}>{listos[p.id] ? t("listo") : t("falta")}</span>
                {sigue === p.id && <span className="ml-2 rounded bg-cyan-900/60 px-1.5 py-0.5 text-xs text-cyan-200">{t("sigue")}</span>}
                <span className="block text-sm text-tenue">{texto.paso(p.id).para}</span>
              </summary>
              <div className="mt-3 space-y-3">{contenido[p.id]}</div>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

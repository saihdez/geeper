"use client";
/** El negocio en uso: su ficha y los 5 pasos, cada uno plegado y que se guarda solo. */
import { avanceNegocio, PASOS_NEGOCIO, siguientePaso, type PasoNegocio } from "@/lib/avance-negocio";
import { memoriaVacia } from "@/lib/memoria";
import type { Negocio } from "@/lib/negocios";
import { PRESETS } from "@/lib/presets";
import { ES_WEB } from "@/lib/web";
import { archivo } from "./comun";
import { DatosNegocio } from "./datos-negocio";
import { PasoDiferencia } from "./paso-diferencia";
import { PasoImagen } from "./paso-imagen";
import { PasoVoz } from "./paso-voz";
import { useMemoria } from "./use-memoria";

export function MiNegocio({ negocio, alEditar }: { negocio: Negocio; alEditar: () => void }) {
  const { datos } = useMemoria();
  const memoria = datos?.negocio?.id === negocio.id ? datos.memoria : memoriaVacia();
  const listos = avanceNegocio(negocio, memoria);
  const sigue = siguientePaso(listos);
  // En la web los datos viven en la PC: sólo se muestran los pasos que no dependen de ella.
  const pasos = PASOS_NEGOCIO.filter((p) => !ES_WEB || p.id === "negocio" || p.id === "crear");
  const contenido: Record<PasoNegocio, React.ReactNode> = {
    negocio: (
      <>
        <p className="break-words text-sm">{PRESETS[negocio.preset].nombre}{negocio.enlace !== "-" ? ` · ${negocio.enlace}` : ""}{negocio.ciudad ? ` · ${negocio.ciudad}` : ""}</p>
        <button type="button" className="boton" onClick={alEditar}>Cambiar nombre, tipo, enlace o voz</button>
        <DatosNegocio />
      </>
    ),
    imagen: <PasoImagen key={negocio.id} negocio={negocio} />,
    voz: <PasoVoz key={negocio.id} negocio={negocio.id} />,
    diferencia: <PasoDiferencia key={negocio.id} negocio={negocio.id} />,
    crear: <a className="boton boton-primario" href="/nuevo">Crear un video</a>,
  };
  return (
    <div className="space-y-3">
      <div className="tarjeta flex flex-wrap items-center gap-3 border-sky-700 p-4">
        {negocio.logo && !ES_WEB && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={archivo(negocio.logo)} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-white/5 object-contain" />
        )}
        <div className="min-w-0 flex-1">
          <h2 className="break-words text-lg font-semibold">{negocio.nombre}</h2>
          <p className="text-sm text-tenue">En uso · {pasos.filter((p) => listos[p.id]).length} de {pasos.length} pasos listos. Todo es opcional.</p>
        </div>
        {[negocio.colores?.principal, negocio.colores?.secundario].map((c, i) => c && <span key={i} className="h-6 w-6 shrink-0 rounded-full border border-borde" style={{ background: c }} aria-hidden="true" />)}
      </div>
      <ol className="space-y-2">
        {pasos.map((p, i) => (
          <li key={p.id}>
            <details className="tarjeta p-4" id={`paso-${p.id}`}>
              <summary className="cursor-pointer">
                <span className="font-medium">{i + 1}. {p.nombre}</span>
                <span className={`ml-2 text-xs ${listos[p.id] ? "text-emerald-300" : "text-amber-300"}`}>{listos[p.id] ? "Listo" : "Falta"}</span>
                {sigue === p.id && <span className="ml-2 rounded bg-cyan-900/60 px-1.5 py-0.5 text-xs text-cyan-200">Sigue por aquí</span>}
                <span className="block text-sm text-tenue">{p.para}</span>
              </summary>
              <div className="mt-3 space-y-3">{contenido[p.id]}</div>
            </details>
          </li>
        ))}
      </ol>
    </div>
  );
}

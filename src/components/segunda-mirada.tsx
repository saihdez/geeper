"use client";
import { useState } from "react";
import type { Mirada } from "@/lib/segunda-mirada";
import { postJson } from "./comun";
import { SelectorModelo } from "./selector-modelo";

/** «Segunda mirada»: qué entiende alguien que no sabe nada del video. La persona compara; no hay nota. */
export function SegundaMirada({ proyectoId }: { proyectoId: string }) {
  const [estado, setEstado] = useState<{ cargando?: boolean; mirada?: Mirada; error?: string }>({});
  const pedir = async () => {
    setEstado({ cargando: true });
    try {
      setEstado({ mirada: await postJson<Mirada>(`/api/proyectos/${proyectoId}/segunda-mirada`, {}) });
    } catch (e) {
      setEstado({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  const m = estado.mirada;

  return (
    <details className="rounded border border-borde p-3 text-sm">
      <summary className="cursor-pointer font-medium">Segunda mirada: ¿se entiende tu video?</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">
          La IA lo mira como alguien que no sabe nada: sólo recibe lo que se oye y lo que se lee en pantalla.
          Usa la tarjeta de video unos segundos.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton py-1 text-sm" disabled={estado.cargando} onClick={() => void pedir()}>
            {estado.cargando ? "Mirando… (hasta 3 min)" : m ? "Mirar otra vez" : "Pedir una segunda mirada"}
          </button>
          <SelectorModelo tarea="segunda-mirada" />
        </div>
        {estado.error && <p className="text-xs text-red-300" role="alert">{estado.error}</p>}
        {m && (
          <div className="space-y-2" role="status">
            <dl className="space-y-1">
              {([["De qué trata", m.trata], ["Para quién es", m.paraQuien], ["Qué te pide que hagas", m.pide]] as const).map(([pregunta, respuesta]) => (
                <div key={pregunta}>
                  <dt className="text-xs text-tenue">{pregunta}</dt>
                  <dd>{respuesta}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="text-xs text-tenue">Lo que no se entiende</p>
              {m.noSeEntiende.length ? (
                <ul className="list-disc pl-5">{m.noSeEntiende.map((x) => <li key={x}>{x}</li>)}</ul>
              ) : (
                <p>No encontró nada confuso.</p>
              )}
            </div>
            <p className="text-xs text-tenue">¿Es lo que querías decir? Si no, cambia lo que se oye o los textos. Aquí no se cambia nada solo.</p>
          </div>
        )}
      </div>
    </details>
  );
}

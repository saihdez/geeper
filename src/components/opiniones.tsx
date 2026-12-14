"use client";
/** «Ideas y pedidos» (/opiniones): tus mensajes con su estado y lo que otros pidieron (docs/OPINIONES.md). */
import { useEffect, useState } from "react";
import { Aviso, Cargando, fecha, pedir } from "./comun";
import { abrirCuentanos, type MensajeOpinion, type ResumenOpiniones } from "./dialogo-opinion";

const NOMBRE_TIPO: Record<MensajeOpinion["tipo"], string> = { error: "Algo no funcionó", idea: "Idea", duda: "Duda", gusto: "¿Quedó como querías?", voto: "Voto", uso: "Números" };

/** El estado de un mensaje, en palabras. */
export function textoEstado(m: Pick<MensajeOpinion, "estado" | "version" | "motivo" | "publico">): { texto: string; clase: string } {
  switch (m.estado) {
    case "pendiente":
      return { texto: "Guardado: se envía cuando haya conexión", clase: "bg-slate-700 text-slate-100" };
    case "recibida":
      return { texto: "Recibido", clase: "bg-sky-900 text-sky-100" };
    case "en-lista":
      return { texto: "En la lista", clase: "bg-violet-900 text-violet-100" };
    case "hecha":
      return { texto: m.version ? `Ya está en la versión ${m.version}` : "Ya está", clase: "bg-emerald-800 text-emerald-100" };
    case "descartada":
      return { texto: m.motivo ? `No se hará: ${m.motivo}` : "No se hará", clase: "bg-zinc-700 text-zinc-200" };
  }
}

export function Opiniones() {
  const [datos, setDatos] = useState<ResumenOpiniones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);

  useEffect(() => {
    const cargar = () => pedir<ResumenOpiniones>("/api/opiniones").then(setDatos).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    void cargar();
    // Al enviar desde el cuadro, la lista se pone al día.
    window.addEventListener("geeper:opiniones", cargar);
    return () => window.removeEventListener("geeper:opiniones", cargar);
  }, []);

  async function actualizar() {
    setActualizando(true);
    try {
      setDatos(await pedir<ResumenOpiniones>("/api/opiniones?forzar"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setActualizando(false);
    }
  }

  return (
    <section className="space-y-6">
      <div className="space-y-2">
        <h1 className="text-xl font-semibold">Ideas y pedidos</h1>
        <p className="text-sm text-tenue">Lo que nos contaste y en qué va. Cuando algo que pediste sale en una versión nueva, te avisamos aquí.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton boton-primario" onClick={() => abrirCuentanos()}>Cuéntanos algo</button>
          {!!datos?.mensajes.length && <button type="button" className="boton" disabled={actualizando} onClick={() => void actualizar()}>{actualizando ? "Revisando…" : "Ver si hay novedades"}</button>}
        </div>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {datos?.envioApagado && <Aviso tipo="alerta">El envío está apagado en esta computadora: tus mensajes se guardan aquí y no salen.</Aviso>}

      <section className="space-y-2" aria-labelledby="tus-mensajes">
        <h2 id="tus-mensajes" className="font-medium">Tus mensajes</h2>
        {!datos && !error && <Cargando />}
        {datos && !datos.mensajes.length && (
          <p className="text-sm text-tenue">Todavía no nos contaste nada. Cuando algo no funcione o se te ocurra una idea, pulsa «Cuéntanos».</p>
        )}
        <ul className="space-y-2">
          {datos?.mensajes.map((m) => {
            const e = textoEstado(m);
            return (
              <li key={m.clave} className="tarjeta space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={`rounded px-2 py-0.5 text-xs ${e.clase}`}>{e.texto}</span>
                  <span className="font-medium">{NOMBRE_TIPO[m.tipo]}</span>
                  <span className="text-xs text-tenue">{fecha(m.creado)}</span>
                </div>
                {m.texto && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>}
              </li>
            );
          })}
        </ul>
      </section>
    </section>
  );
}

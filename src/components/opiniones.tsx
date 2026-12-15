"use client";
/** «Ideas y pedidos» (/opiniones): tus mensajes con su estado y lo que otros pidieron (docs/OPINIONES.md). */
import { useEffect, useState } from "react";
import { Aviso, Cargando, fecha, pedir } from "./comun";
import { abrirCuentanos, enviarOpinion, type MensajeOpinion, type ResumenOpiniones } from "./dialogo-opinion";

interface Idea {
  numero: number;
  titulo: string;
  resumen: string;
  personas: number;
}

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
                {m.adjunto && <p className="text-xs text-tenue">📎 Con un archivo .{m.adjunto}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      <LoQueOtrosPidieron />
    </section>
  );
}

/** Las ideas públicas abiertas, con «Yo también lo quiero» (un voto por idea desde esta PC). */
function LoQueOtrosPidieron() {
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [votos, setVotos] = useState<number[]>([]);
  const [enviando, setEnviando] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pedir<{ ideas: Idea[]; votos: number[] }>("/api/opiniones/ideas")
      .then((d) => {
        setIdeas(d.ideas);
        setVotos(d.votos);
      })
      .catch(() => setIdeas([]));
  }, []);

  async function sumarme(numero: number) {
    setEnviando(numero);
    setError(null);
    try {
      await enviarOpinion({ tipo: "voto", ref: numero, pantalla: location.pathname });
      setVotos((v) => [...v, numero]);
      window.dispatchEvent(new Event("geeper:opiniones"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setEnviando(null);
    }
  }

  return (
    <section className="space-y-2" aria-labelledby="otros-pidieron">
      <h2 id="otros-pidieron" className="font-medium">Lo que otros pidieron</h2>
      <p className="text-sm text-tenue">Si también lo quieres, súmate: lo que más gente pide se hace antes.</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!ideas && <Cargando />}
      {ideas && !ideas.length && <p className="text-sm text-tenue">Por ahora no hay ideas para mostrar.</p>}
      <ul className="space-y-2">
        {ideas?.map((i) => {
          const votada = votos.includes(i.numero);
          return (
            <li key={i.numero} className="tarjeta flex flex-wrap items-start justify-between gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium [overflow-wrap:anywhere]">{i.titulo}</p>
                {i.resumen && <p className="text-tenue [overflow-wrap:anywhere]">{i.resumen}</p>}
                {i.personas > 0 && <p className="text-xs text-tenue">{i.personas === 1 ? "La pidió 1 persona" : `La pidieron ${i.personas} personas`}</p>}
              </div>
              <button type="button" className="boton shrink-0" disabled={votada || enviando !== null} aria-pressed={votada} onClick={() => void sumarme(i.numero)}>
                {votada ? "✓ Te sumaste" : enviando === i.numero ? "Enviando…" : "Yo también lo quiero"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

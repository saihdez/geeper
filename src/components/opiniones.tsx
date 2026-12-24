"use client";
/** «Ideas y pedidos» (/opiniones): tus mensajes con su estado y lo que otros pidieron (docs/OPINIONES.md). */
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { Traductor } from "@/i18n/ajustes";
import { Aviso, Cargando, fecha, pedir } from "./comun";
import { abrirCuentanos, enviarOpinion, type MensajeOpinion, type ResumenOpiniones } from "./dialogo-opinion";
import { Secciones, usePaginado } from "./ventanas";

interface Idea {
  numero: number;
  titulo: string;
  resumen: string;
  personas: number;
}

/** El estado de un mensaje, en palabras. */
export function textoEstado(m: Pick<MensajeOpinion, "estado" | "version" | "motivo" | "publico">, t: Traductor<"ajustes.opiniones">): { texto: string; clase: string } {
  switch (m.estado) {
    case "pendiente":
      return { texto: t("estado.pendiente"), clase: "bg-slate-700 text-slate-100" };
    case "recibida":
      return { texto: t("estado.recibida"), clase: "bg-sky-900 text-sky-100" };
    case "en-lista":
      return { texto: t("estado.enLista"), clase: "bg-violet-900 text-violet-100" };
    case "hecha":
      return { texto: m.version ? t("estado.hechaVersion", { version: m.version }) : t("estado.hecha"), clase: "bg-emerald-800 text-emerald-100" };
    case "descartada":
      return { texto: m.motivo ? t("estado.descartadaMotivo", { motivo: m.motivo }) : t("estado.descartada"), clase: "bg-zinc-700 text-zinc-200" };
  }
}

/** Un mensaje más largo que esto se ve recortado; se toca para leerlo entero. */
const LARGO = 280;

export function Opiniones() {
  const t = useTranslations("ajustes.opiniones");
  const [datos, setDatos] = useState<ResumenOpiniones | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const mensajes = usePaginado(datos?.mensajes ?? [], 6);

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
        <h1 className="titulo-pagina">{t("titulo")}</h1>
        <p className="text-sm text-tenue">{t("intro")}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="boton boton-primario" onClick={() => abrirCuentanos()}>{t("cuentanos")}</button>
          {!!datos?.mensajes.length && <button type="button" className="boton" disabled={actualizando} onClick={() => void actualizar()}>{actualizando ? t("revisando") : t("verNovedades")}</button>}
        </div>
      </div>

      {error && <Aviso tipo="error">{error}</Aviso>}
      {datos?.envioApagado && <Aviso tipo="alerta">{t("envioApagado")}</Aviso>}

      <Secciones grupo="opiniones" etiqueta={t("titulo")} items={[{ id: "mensajes", titulo: t("tusMensajes"), contenido: (
      <section className="space-y-3">
        {!datos && !error && <Cargando />}
        {datos && !datos.mensajes.length && (
          <p className="text-sm text-tenue">{t("nadaTodavia")}</p>
        )}
        <ul className="space-y-2">
          {mensajes.pagina.map((m) => {
            const e = textoEstado(m, t);
            return (
              <li key={m.clave} className="tarjeta space-y-1 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className={`rounded px-2 py-0.5 text-xs ${e.clase}`}>{e.texto}</span>
                  <span className="font-medium">{t(`tipos.${m.tipo}`)}</span>
                  <span className="text-xs text-tenue">{fecha(m.creado)}</span>
                </div>
                {m.texto && (m.texto.length > LARGO ? (
                  <details>
                    <summary className="cursor-pointer [overflow-wrap:anywhere]">{m.texto.slice(0, LARGO).trimEnd()}…</summary>
                    <p className="mt-2 max-h-80 overflow-y-auto whitespace-pre-wrap border-t border-borde pt-2 [overflow-wrap:anywhere]">{m.texto}</p>
                  </details>
                ) : <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.texto}</p>)}
                {m.adjunto && <p className="text-xs text-tenue">{t("conArchivo", { adjunto: m.adjunto })}</p>}
              </li>
            );
          })}
        </ul>
        {mensajes.botones}
      </section>
      ) }, { id: "ideas", titulo: t("otrosPidieron"), contenido: <LoQueOtrosPidieron /> }]} />
    </section>
  );
}

/** Las ideas públicas abiertas, con «Yo también lo quiero» (un voto por idea desde esta PC). */
function LoQueOtrosPidieron() {
  const t = useTranslations("ajustes.opiniones");
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [votos, setVotos] = useState<number[]>([]);
  const [enviando, setEnviando] = useState<number | null>(null);
  const porPagina = usePaginado(ideas ?? [], 6);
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
    <section className="space-y-3">
      <p className="text-sm text-tenue">{t("sumate")}</p>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!ideas && <Cargando />}
      {ideas && !ideas.length && <p className="text-sm text-tenue">{t("sinIdeas")}</p>}
      <ul className="space-y-2">
        {porPagina.pagina.map((i) => {
          const votada = votos.includes(i.numero);
          return (
            <li key={i.numero} className="tarjeta flex flex-wrap items-start justify-between gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="font-medium [overflow-wrap:anywhere]">{i.titulo}</p>
                {i.resumen && <p className="text-tenue [overflow-wrap:anywhere]">{i.resumen}</p>}
                {i.personas > 0 && <p className="text-xs text-tenue">{t("personas", { n: i.personas })}</p>}
              </div>
              <button type="button" className="boton shrink-0" disabled={votada || enviando !== null} aria-pressed={votada} onClick={() => void sumarme(i.numero)}>
                {votada ? t("teSumaste") : enviando === i.numero ? t("enviando") : t("yoTambien")}
              </button>
            </li>
          );
        })}
      </ul>
      {porPagina.botones}
    </section>
  );
}

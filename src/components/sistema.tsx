"use client";
import { AjustesOpiniones } from "./dialogo-opinion";
import Link from "next/link";
import { AvisoPrivados } from "./aviso-privados";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso, pedir, postJson } from "./comun";
import { idiomaFormato } from "@/lib/formato";
import type { Traductor } from "@/i18n/ajustes";
import { IaNemotron } from "./ia-nemotron";
import { InstalarHerramienta } from "./instalar-herramienta";
import { InstalarWan2gp } from "./instalar-wan2gp";
import { LiberarEspacio } from "./liberar-espacio";
import { Novedades } from "./novedades";
import { PrepararEstudio } from "./preparar-estudio";
import { ModelosIaBajar } from "./modelos-ia-bajar";
import { ES_WEB } from "@/lib/web";
import { useFraseServidor } from "@/i18n/textos";
import { Secciones } from "./ventanas";
import { EnLinea } from "./en-linea";
import { Telefono } from "./telefono";
import { Computadoras } from "./computadoras";
import { UsoDelEquipo } from "./uso-equipo";

interface Chequeo { nombre: string; ok: boolean; aviso?: boolean; detalle: string; arreglo?: string; reparo?: string }
interface Hecho { reparo: string; ok: boolean; texto: string }

/** Cómo va la copia de seguridad diaria (lo arma estadoRespaldo en el servidor). */
export interface Respaldo { hecho: string | null; dias: number | null; copia: string | null; error: string | null; aviso: string | null; otroDisco: boolean }

interface Revision { chequeos: Chequeo[]; revisado: string; respaldo?: Respaldo }

/** Revisa al entrar y con «Volver a revisar» (sin repetir solo: cada revisión lanza varios programas). */
function useRevision() {
  const [datos, setDatos] = useState<Revision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [revisando, setRevisando] = useState(false);
  const turno = useRef(0);
  const revisar = useCallback(async (forzar: boolean) => {
    const mio = ++turno.current;
    setRevisando(true);
    try {
      const d = await pedir<Revision>(`/api/sistema${forzar ? "?forzar" : ""}`);
      if (turno.current === mio) {
        setDatos(d);
        setError(null);
      }
    } catch (e) {
      if (turno.current === mio) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (turno.current === mio) setRevisando(false);
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void revisar(false), 0);
    const contador = turno; // al salir, cualquier respuesta pendiente queda descartada
    return () => {
      clearTimeout(t);
      contador.current++;
    };
  }, [revisar]);
  return { datos, error, revisando, recargar: () => revisar(true) };
}

/** Estado de un chequeo con signo y en palabras: el signo solo es mudo para el lector de pantalla. */
export function estadoChequeo(c: Pick<Chequeo, "ok" | "aviso">, t: Traductor<"ajustes.sistema">): { signo: string; texto: string; clase: string } {
  if (c.ok) return { signo: "✓", texto: t("estado.listo"), clase: "text-emerald-400" };
  if (c.aviso) return { signo: "!", texto: t("estado.conAviso"), clase: "text-amber-300" };
  return { signo: "✗", texto: t("estado.falla"), clase: "text-red-400" };
}

const fechaLarga = (iso: string) => new Date(iso).toLocaleString(idiomaFormato(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Qué decir de la copia de seguridad: aviso si no hay, si tiene más de 2 días o si no llegó al otro disco. */
export function textoRespaldo(r: Respaldo, t: Traductor<"ajustes.sistema">, fecha: (iso: string) => string = fechaLarga, decir: (texto: string) => string = (x) => x): { tipo: "ok" | "alerta"; titulo: string; detalle: string } {
  if (r.aviso) {
    const detalle = r.dias === null || r.dias > 2 ? t("respaldo.unaVezAlDia") : t("respaldo.otroDiscoConectado");
    return { tipo: "alerta", titulo: decir(r.aviso), detalle };
  }
  const donde = r.copia ? t("respaldo.enOtroDisco") : r.otroDisco ? t("respaldo.proximaOtroDisco") : t("respaldo.soloAqui");
  return { tipo: "ok", titulo: t("respaldo.alDia", { fecha: r.hecho ? fecha(r.hecho) : "—" }), detalle: donde };
}

function CopiaSeguridad({ respaldo }: { respaldo: Respaldo }) {
  const tr = useTranslations("ajustes.sistema");
  const fr = useFraseServidor();
  const t = textoRespaldo(respaldo, tr, undefined, fr);
  return (
    <Aviso tipo={t.tipo}>
      <p className="font-medium">{t.titulo}</p>
      <p className="text-tenue">{t.detalle}</p>
    </Aviso>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString(idiomaFormato(), { hour: "2-digit", minute: "2-digit" });

/** «Todo bien» o qué falta, en una línea, antes de la lista. */
export function resumenChequeos(chequeos: Pick<Chequeo, "nombre" | "ok" | "aviso">[], t: Traductor<"ajustes.sistema">, decir: (texto: string) => string = (x) => x): { bien: boolean; texto: string } {
  const mal = chequeos.filter((c) => !c.ok && !c.aviso);
  if (!mal.length) return { bien: true, texto: t("resumenBien") };
  return { bien: false, texto: t("resumenFalta", { n: mal.length, lista: mal.map((c) => decir(c.nombre)).join(", ") }) };
}

/** Problemas que se ven al llegar: al arreglar uno aparece el siguiente. */
const PROBLEMAS_A_LA_VEZ = 3;

/**
 * «Arreglar todo»: un solo botón para lo que Geeper sabe arreglar solo (encender Docker, levantar
 * MoneyPrinterTurbo, instalar lo que falta). Dice qué hizo con cada cosa y vuelve a revisar.
 */
function ArreglarTodo({ chequeos, alTerminar }: { chequeos: Chequeo[]; alTerminar: () => Promise<void> }) {
  const t = useTranslations("ajustes.sistema");
  const fr = useFraseServidor();
  const [arreglando, setArreglando] = useState(false);
  const [hechos, setHechos] = useState<Hecho[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pendientes = chequeos.filter((c) => c.reparo && (!c.ok || c.aviso));
  if (!pendientes.length && !hechos && !error) return null;
  async function arreglar() {
    setArreglando(true);
    setError(null);
    setHechos(null);
    try {
      const r = await postJson<{ hechos: Hecho[] }>("/api/sistema/reparar", {});
      setHechos(r.hechos);
      await alTerminar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setArreglando(false);
    }
  }
  return (
    <div className="tarjeta space-y-2 p-3 text-sm">
      {pendientes.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>
            <span className="font-medium">{t("arreglar.una", { n: pendientes.length })}</span>
            <span className="block text-xs text-tenue">{pendientes.map((c) => fr(c.nombre)).join(" · ")}</span>
          </p>
          <button type="button" className="boton boton-primario" disabled={arreglando} onClick={() => void arreglar()}>
            {arreglando ? t("arreglar.arreglando") : t("arreglar.todo")}
          </button>
        </div>
      )}
      {hechos && (
        <ul className="space-y-1" role="status">
          {hechos.length === 0 && <li className="text-tenue">{t("arreglar.nada")}</li>}
          {hechos.map((h) => (
            <li key={h.reparo}><span aria-hidden className={h.ok ? "text-emerald-400" : "text-red-400"}>{h.ok ? "✓" : "✗"}</span> {fr(h.texto)}</li>
          ))}
        </ul>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

export function Sistema() {
  const t = useTranslations("ajustes.sistema");
  const fr = useFraseServidor();
  const { datos, error, revisando, recargar } = useRevision();
  const [verTodo, setVerTodo] = useState(false);
  const resumen = datos ? resumenChequeos(datos.chequeos, t, fr) : null;

  function listaDiagnosticos() {
    return (
      <ul className="space-y-2">
        {datos?.chequeos.filter((c) => verTodo || !c.ok || c.aviso).slice(0, verTodo ? undefined : PROBLEMAS_A_LA_VEZ).map((c) => {
          const e = estadoChequeo(c, t);
          return (
            <li key={c.nombre} id={c.nombre.startsWith("Wan2GP") ? "wan2gp" : undefined} className="tarjeta scroll-mt-4 p-3 text-sm [overflow-wrap:anywhere]">
              <span aria-hidden className={e.clase}>{e.signo}</span> <span className="sr-only">{e.texto}:</span>{" "}
              <span className="font-medium">{fr(c.nombre)}</span>: <span className="text-tenue">{fr(c.detalle)}</span>
              {c.arreglo && (!c.ok || c.aviso) && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer text-tenue">{t("verComoArreglarlo")}</summary>
                  <p className="mt-1 font-mono text-amber-200">→ {fr(c.arreglo)}</p>
                </details>
              )}
              {c.nombre.startsWith("PhotoCraft") && !c.ok && <InstalarHerramienta api="/api/sistema/photocraft" alTerminar={() => void recargar()} paraQue={t("photocraft")} />}
              {c.nombre.startsWith("Wan2GP") && !c.ok && <InstalarWan2gp alTerminar={() => void recargar()} />}
              {c.nombre.startsWith("Blender") && !c.ok && (
                <InstalarHerramienta api="/api/sistema/blender" alTerminar={() => void recargar()} paraQue={t("blender")} />
              )}
              {c.nombre.startsWith("VectorCraft") && !c.ok && (
                <InstalarHerramienta api="/api/sistema/vectorcraft" paraQue={t("vectorcraft")} />
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="space-y-3">
      <div className="max-sm:flex max-sm:flex-wrap max-sm:items-center max-sm:justify-between max-sm:gap-2 sm:space-y-3">
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <p className="text-sm text-tenue max-sm:hidden">{t("intro")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton" disabled={revisando} onClick={() => void recargar()}>
          {revisando ? t("revisando") : t("volverARevisar")}
        </button>
        {datos && <span className="text-xs text-tenue max-sm:sr-only" role="status">{t("revisadoALas", { hora: hora(datos.revisado) })}</span>}
      </div>
      </div>
      {/* El resumen ocupa desde el principio el recuadro de «Revisando…»: al llegar no empuja lo de abajo. */}
      {resumen ? <Aviso tipo={resumen.bien ? "ok" : "alerta"}><p className="font-medium">{resumen.texto}</p></Aviso>
        : error ? <Aviso tipo="error">{error}</Aviso>
        : <Aviso tipo="info"><p className="font-medium">{t("revisandoLargo")}</p></Aviso>}
      <Secciones grupo="sistema" etiqueta={t("titulo")} listo={!!datos} items={[
        { id: "revision", titulo: t("secciones.revision"), aviso: resumen?.bien === false, contenido: (
          <>
            {datos && !ES_WEB && <ArreglarTodo chequeos={datos.chequeos} alTerminar={recargar} />}
            <AvisoPrivados alCambiar={() => void recargar()} />
            {datos?.respaldo && <CopiaSeguridad respaldo={datos.respaldo} />}
            {listaDiagnosticos()}
            {datos && (
              <button type="button" className="boton" aria-expanded={verTodo} onClick={() => setVerTodo((v) => !v)}>
                {verTodo ? t("verSoloFalta") : t("verTodo")}
              </button>
            )}
          </>
        ) },
        { id: "uso", titulo: t("secciones.uso"), perezoso: true, contenido: <UsoDelEquipo /> },
        { id: "en-linea", titulo: t("secciones.enLinea"), perezoso: true, contenido: <EnLinea /> },
        !ES_WEB && { id: "telefono", titulo: t("secciones.telefono"), perezoso: true, contenido: <Telefono /> },
        !ES_WEB && { id: "computadoras", titulo: t("secciones.computadoras"), perezoso: true, contenido: <Computadoras /> },
        { id: "estudio", titulo: t("secciones.estudio"), contenido: <PrepararEstudio alTerminar={() => void recargar()} /> },
        !ES_WEB && { id: "ia", titulo: t("secciones.ia"), contenido: <><ModelosIaBajar /><IaNemotron /></> },
        { id: "espacio", titulo: t("secciones.espacio"), contenido: <LiberarEspacio /> },
        { id: "mas", titulo: t("secciones.mas"), contenido: (
          <>
            <AjustesOpiniones />
            {!ES_WEB && (
              <p className="tarjeta p-3 text-sm">
                {t.rich("web", { b: (c) => <span className="font-medium">{c}</span>, enlace: (c) => <Link href="/sistema/web" className="underline">{c}</Link> })}
              </p>
            )}
            <Novedades />
          </>
        ) },
      ]} />
    </section>
  );
}

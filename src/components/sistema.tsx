"use client";
import { AjustesOpiniones } from "./dialogo-opinion";
import Link from "next/link";
import { AvisoPrivados } from "./aviso-privados";
import { useCallback, useEffect, useRef, useState } from "react";
import { Aviso, pedir, postJson } from "./comun";
import { IDIOMA_FORMATO } from "@/lib/formato";
import { IaNemotron } from "./ia-nemotron";
import { InstalarHerramienta } from "./instalar-herramienta";
import { InstalarWan2gp } from "./instalar-wan2gp";
import { LiberarEspacio } from "./liberar-espacio";
import { Novedades } from "./novedades";
import { PrepararEstudio } from "./preparar-estudio";
import { ModelosIaBajar } from "./modelos-ia-bajar";
import { ES_WEB } from "@/lib/web";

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
export function estadoChequeo(c: Pick<Chequeo, "ok" | "aviso">): { signo: string; texto: string; clase: string } {
  if (c.ok) return { signo: "✓", texto: "Listo", clase: "text-emerald-400" };
  if (c.aviso) return { signo: "!", texto: "Con aviso", clase: "text-amber-300" };
  return { signo: "✗", texto: "Falta o falla", clase: "text-red-400" };
}

const fechaLarga = (iso: string) => new Date(iso).toLocaleString(IDIOMA_FORMATO, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

/** Qué decir de la copia de seguridad: aviso si no hay, si tiene más de 2 días o si no llegó al otro disco. */
export function textoRespaldo(r: Respaldo, fecha: (iso: string) => string = fechaLarga): { tipo: "ok" | "alerta"; titulo: string; detalle: string } {
  if (r.aviso) {
    const detalle =
      r.dias === null || r.dias > 2
        ? "Se hace sola una vez al día mientras Geeper está abierto. Déjalo abierto un rato para que haga una."
        : "Revisa que el otro disco esté conectado. La copia de la base sí quedó en esta computadora.";
    return { tipo: "alerta", titulo: r.aviso, detalle };
  }
  const donde = r.copia
    ? "También quedó guardada en el otro disco."
    : r.otroDisco
      ? "La próxima también se guardará en el otro disco."
      : "Se guarda sólo en esta computadora: no hay otro disco elegido.";
  return { tipo: "ok", titulo: `Copia de seguridad al día: la última es del ${r.hecho ? fecha(r.hecho) : "—"}.`, detalle: donde };
}

function CopiaSeguridad({ respaldo }: { respaldo: Respaldo }) {
  const t = textoRespaldo(respaldo);
  return (
    <Aviso tipo={t.tipo}>
      <p className="font-medium">{t.titulo}</p>
      <p className="text-tenue">{t.detalle}</p>
    </Aviso>
  );
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

/** «Todo bien» o qué falta, en una línea, antes de la lista. */
export function resumenChequeos(chequeos: Pick<Chequeo, "nombre" | "ok" | "aviso">[]): { bien: boolean; texto: string } {
  const mal = chequeos.filter((c) => !c.ok && !c.aviso);
  if (!mal.length) return { bien: true, texto: "Todo bien: Geeper tiene lo que necesita." };
  return { bien: false, texto: `${mal.length === 1 ? "Falta una cosa" : `Faltan ${mal.length} cosas`}: ${mal.map((c) => c.nombre).join(", ")}.` };
}

/** Problemas que se ven al llegar: al arreglar uno aparece el siguiente. */
const PROBLEMAS_A_LA_VEZ = 3;

/**
 * «Arreglar todo»: un solo botón para lo que Geeper sabe arreglar solo (encender Docker, levantar
 * MoneyPrinterTurbo, instalar lo que falta). Dice qué hizo con cada cosa y vuelve a revisar.
 */
function ArreglarTodo({ chequeos, alTerminar }: { chequeos: Chequeo[]; alTerminar: () => Promise<void> }) {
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
            <span className="font-medium">{pendientes.length === 1 ? "1 cosa se puede arreglar sola" : `${pendientes.length} cosas se pueden arreglar solas`}</span>
            <span className="block text-xs text-tenue">{pendientes.map((c) => c.nombre).join(" · ")}</span>
          </p>
          <button type="button" className="boton boton-primario" disabled={arreglando} onClick={() => void arreglar()}>
            {arreglando ? "Arreglando… puede tardar un par de minutos" : "Arreglar todo"}
          </button>
        </div>
      )}
      {hechos && (
        <ul className="space-y-1" role="status">
          {hechos.length === 0 && <li className="text-tenue">No había nada que arreglar.</li>}
          {hechos.map((h) => (
            <li key={h.reparo}><span aria-hidden className={h.ok ? "text-emerald-400" : "text-red-400"}>{h.ok ? "✓" : "✗"}</span> {h.texto}</li>
          ))}
        </ul>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}

export function Sistema() {
  const { datos, error, revisando, recargar } = useRevision();
  const [verTodo, setVerTodo] = useState(false);
  const resumen = datos ? resumenChequeos(datos.chequeos) : null;
  return (
    <section className="space-y-3">
      <h1 className="titulo-pagina">Sistema</h1>
      <p className="text-sm text-tenue">Revisa qué programas están instalados y si funcionan. Mirar no cambia nada; sólo cambian cosas los botones de instalar o arreglar.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="boton" disabled={revisando} onClick={() => void recargar()}>
          {revisando ? "Revisando…" : "Volver a revisar"}
        </button>
        {datos && <span className="text-xs text-tenue" role="status">Revisado a las {hora(datos.revisado)}</span>}
      </div>
      {/* El resumen ocupa desde el principio el recuadro de «Revisando…»: al llegar no empuja lo de abajo. */}
      {resumen ? <Aviso tipo={resumen.bien ? "ok" : "alerta"}><p className="font-medium">{resumen.texto}</p></Aviso>
        : error ? <Aviso tipo="error">{error}</Aviso>
        : <Aviso tipo="info"><p className="font-medium">Revisando… puede tardar unos segundos.</p></Aviso>}
      {datos && !ES_WEB && <ArreglarTodo chequeos={datos.chequeos} alTerminar={recargar} />}
      <PrepararEstudio alTerminar={() => void recargar()} />
      {!ES_WEB && <ModelosIaBajar />}
      {!ES_WEB && <IaNemotron />}
      <AvisoPrivados alCambiar={() => void recargar()} />
      <LiberarEspacio />
      <AjustesOpiniones />
      {!ES_WEB && (
        <p className="tarjeta p-3 text-sm">
          <span className="font-medium">Geeper en la web:</span> úsalo desde el navegador con la potencia de esta PC.{" "}
          <Link href="/sistema/web" className="underline">Conectar o desconectar</Link>
        </p>
      )}
      {/* Llega con la revisión, como la lista: va junto a ella para no empujar las tarjetas de arriba. */}
      {datos?.respaldo && <CopiaSeguridad respaldo={datos.respaldo} />}
      <ul className="space-y-2">
        {datos?.chequeos.filter((c) => verTodo || !c.ok || c.aviso).slice(0, verTodo ? undefined : PROBLEMAS_A_LA_VEZ).map((c) => {
          const e = estadoChequeo(c);
          return (
            <li key={c.nombre} id={c.nombre.startsWith("Wan2GP") ? "wan2gp" : undefined} className="tarjeta scroll-mt-4 p-3 text-sm [overflow-wrap:anywhere]">
              <span aria-hidden className={e.clase}>{e.signo}</span> <span className="sr-only">{e.texto}:</span>{" "}
              <span className="font-medium">{c.nombre}</span>: <span className="text-tenue">{c.detalle}</span>
              {c.arreglo && (!c.ok || c.aviso) && (
                <details className="mt-1 text-xs">
                  <summary className="cursor-pointer text-tenue">Ver cómo arreglarlo</summary>
                  <p className="mt-1 font-mono text-amber-200">→ {c.arreglo}</p>
                </details>
              )}
              {c.nombre.startsWith("PhotoCraft") && !c.ok && <InstalarHerramienta api="/api/sistema/photocraft" alTerminar={() => void recargar()} paraQue="Sirve para las portadas y los looks de color. Es gratuita y de código abierto; ocupa unos 140 MB." />}
              {c.nombre.startsWith("Wan2GP") && !c.ok && <InstalarWan2gp alTerminar={() => void recargar()} />}
              {c.nombre.startsWith("Blender") && !c.ok && (
                <InstalarHerramienta api="/api/sistema/blender" alTerminar={() => void recargar()} paraQue="Sirve para hacer escenas 3D (títulos, logos y productos en 3D). Es gratuito y de código abierto; se baja de blender.org (unos 400 MB)." />
              )}
              {c.nombre.startsWith("VectorCraft") && !c.ok && (
                <InstalarHerramienta api="/api/sistema/vectorcraft" paraQue="Sirve para usar logos de Illustrator, PDF, EPS o Affinity (los convierte a SVG nítido) y para vectorizar un logo PNG. Es gratuita y de código abierto; ocupa unos 160 MB." />
              )}
            </li>
          );
        })}
      </ul>
      {datos && (
        <button type="button" className="boton" aria-expanded={verTodo} onClick={() => setVerTodo((v) => !v)}>
          {verTodo ? "Ver sólo lo que falta" : "Ver todo lo revisado"}
        </button>
      )}
      {verTodo && (
        <div className="pt-4">
          <Novedades />
        </div>
      )}
    </section>
  );
}

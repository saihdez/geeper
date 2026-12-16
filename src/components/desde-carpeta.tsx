"use client";
import Link from "next/link";
import { useState } from "react";
import { Aviso, archivo, Barra, Cargando, postJson, useSondeo, LineaFalta } from "./comun";

interface Listado {
  ruta: string;
  nombre: string;
  padre: string | null;
  motivo: string | null;
  carpetas: { nombre: string; ruta: string }[];
  accesos: { nombre: string; ruta: string }[];
}

interface Video {
  id: string;
  estado: string;
  etapa: string;
  progreso: number;
  error: string | null;
  /** El proyecto de «Mis videos» donde quedó este video. */
  proyecto: string | null;
  carpeta: string;
  video: string | null;
  portada: string | null;
  texto: string | null;
}

const FORMAS = [["vertical", "Vertical", "Para el teléfono"], ["horizontal", "Horizontal", "Para YouTube o tu página"], ["cuadrado", "Cuadrado", "Para el muro"]] as const;

/** Navegador de carpetas: subir, entrar, «Usar esta carpeta», o pegar la dirección. */
function Carpetas({ elegida, elegir }: { elegida: string; elegir: (ruta: string) => void }) {
  const [ruta, setRuta] = useState("");
  const [pegada, setPegada] = useState("");
  const { datos, error } = useSondeo<Listado>(`/api/carpetas?ruta=${encodeURIComponent(ruta)}`, 60_000);
  const ir = (r: string) => setRuta(r);

  if (elegida)
    return (
      <div className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="min-w-0 break-all text-sm">Elegiste: <strong>{elegida.split("/").pop()}</strong></span>
        <button type="button" className="boton" onClick={() => elegir("")}>Cambiar</button>
      </div>
    );
  return (
    <div className="tarjeta space-y-2 p-3">
      <div className="flex flex-wrap gap-2">
        {datos?.padre && <button type="button" className="boton" onClick={() => ir(datos.padre!)}>↑ Subir</button>}
        {datos?.accesos.map((a) => <button key={a.ruta} type="button" className="boton" onClick={() => ir(a.ruta)}>{a.nombre}</button>)}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!datos && !error && <Cargando />}
      {datos && (
        <>
          <p className="break-all text-sm font-medium">{datos.nombre}</p>
          <ul className="max-h-64 overflow-y-auto" aria-label="Carpetas">
            {datos.carpetas.map((c) => (
              <li key={c.ruta}>
                <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm hover:bg-white/5" onClick={() => ir(c.ruta)}>📁 {c.nombre}</button>
              </li>
            ))}
            {!datos.carpetas.length && <li className="px-2 py-1.5 text-sm text-tenue">No hay más carpetas aquí.</li>}
          </ul>
          {datos.motivo
            ? <p className="text-xs text-tenue">{datos.motivo}</p>
            : <button type="button" className="boton boton-primario" onClick={() => elegir(datos.ruta)}>Usar esta carpeta</button>}
        </>
      )}
      <div className="flex flex-wrap items-end gap-2 border-t border-borde pt-2">
        <label className="min-w-0 flex-1">
          <span className="etiqueta">O pega la dirección de la carpeta</span>
          <input className="campo" value={pegada} onChange={(e) => setPegada(e.target.value)} placeholder="C:\Users\tu nombre\Pictures\mi evento"
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              ir(pegada);
            }} />
        </label>
        <button type="button" className="boton" disabled={!pegada.trim()} onClick={() => ir(pegada)}>Ir</button>
      </div>
    </div>
  );
}

function Tarjeta({ v, recargar }: { v: Video; recargar: () => Promise<void> }) {
  const haciendose = v.estado === "pendiente" || v.estado === "corriendo";
  return (
    <li className="tarjeta space-y-2 p-3">
      <p className="text-sm font-medium">{v.carpeta}</p>
      {haciendose && (
        <>
          <p className="text-sm text-tenue" role="status">{v.estado === "pendiente" ? "En espera" : v.etapa}</p>
          <Barra valor={v.progreso} etiqueta={`Avance del video de ${v.carpeta}`} />
          <button type="button" className="boton" onClick={() => postJson(`/api/trabajos/${v.id}`, { accion: "cancelar" }).then(recargar)}>Cancelar</button>
        </>
      )}
      {v.error && <Aviso tipo="error">{v.error}</Aviso>}
      {v.estado === "cancelado" && <p className="text-sm text-tenue">Cancelado.</p>}
      {!haciendose && !v.video && (
        <button type="button" className="boton" onClick={() => fetch(`/api/brag?id=${encodeURIComponent(v.id)}`, { method: "DELETE" }).then(recargar)}>Quitar de la lista</button>
      )}
      {v.video && (
        <>
          <video className="max-h-96 w-full rounded-lg bg-black" controls preload="none" src={archivo(v.video)} poster={v.portada ? archivo(v.portada) : undefined} />
          <a className="boton" href={archivo(v.video, true)}>Descargar</a>
          {v.proyecto && <Link className="boton" href={`/proyectos/${v.proyecto}`}>Verlo en Mis videos</Link>}
          {v.texto && (
            <div>
              <p className="etiqueta">Texto para publicarlo</p>
              <p className="whitespace-pre-wrap rounded-lg border border-borde p-2 text-sm">{v.texto}</p>
              <button type="button" className="boton mt-2" onClick={() => void navigator.clipboard.writeText(v.texto!)}>Copiar texto</button>
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** «Nuevo video → Desde una carpeta». */
export function DesdeCarpeta() {
  const { datos, error, recargar } = useSondeo<{ falta: string | null; videos: Video[] }>("/api/brag", 4000, ["trabajos"]);
  const [carpeta, setCarpeta] = useState("");
  const [pedido, setPedido] = useState("");
  const [forma, setForma] = useState<(typeof FORMAS)[number][0]>("vertical");
  const [segundos, setSegundos] = useState(20);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const ocupado = !!datos?.videos.some((v) => v.estado === "pendiente" || v.estado === "corriendo");
  const faltan = [...(carpeta ? [] : ["elegir una carpeta"]), ...(ocupado ? ["que termine el video que se está haciendo"] : [])];

  async function crear(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setFallo(null);
    try {
      await postJson("/api/brag", { carpeta, pedido, forma, segundos });
      setPedido("");
      await recargar();
    } catch (err) {
      setFallo(err instanceof Error ? err.message : String(err));
    } finally {
      setEnviando(false);
    }
  }

  if (error && !datos) return <Aviso tipo="error">{error}</Aviso>;
  if (!datos) return <Cargando />;
  return (
    <div className="space-y-6">
      <form onSubmit={crear} className="space-y-6">
        <p className="text-sm text-tenue">Elige una carpeta con tu proyecto o con tus fotos y videos. Claude la mira y arma un video corto con música.</p>
        {datos.falta && <Aviso tipo="alerta">{datos.falta}</Aviso>}
        <section>
          <h2 className="mb-2 font-medium">1. ¿Qué carpeta?</h2>
          <Carpetas elegida={carpeta} elegir={setCarpeta} />
        </section>
        <section className="space-y-3">
          <h2 className="font-medium">2. ¿Qué video quieres?</h2>
          <label className="block">
            <span className="etiqueta">Cuéntalo con tus palabras (si quieres)</span>
            <textarea className="campo" rows={3} maxLength={2000} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="Uno alegre que muestre las fotos de la fiesta" />
          </label>
          <fieldset>
            <legend className="etiqueta">Forma</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {FORMAS.map(([v, nombre, desc]) => (
                <label key={v} className="opcion-tarjeta p-2">
                  <input type="radio" name="brag-forma" value={v} checked={forma === v} onChange={() => setForma(v)} className="sr-only" />
                  <span className="block text-sm font-medium">{nombre}</span>
                  <span className="block text-xs text-tenue">{desc}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="etiqueta">Duración</span>
            <select className="campo" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
              <option value={15}>15 segundos</option>
              <option value={20}>20 segundos</option>
              <option value={30}>30 segundos</option>
            </select>
          </label>
        </section>
        <Aviso tipo="alerta">
          <p className="font-medium">Antes de crear:</p>
          <ul className="list-disc pl-5">
            <li>Gasta parte del límite de tu suscripción de Claude.</li>
            <li>Se envía una copia de la carpeta a Anthropic, la empresa de Claude. Las claves y las bases de datos no se copian.</li>
            <li>No elijas carpetas con datos de tus clientes.</li>
            <li>Tarda de 10 a 20 minutos.</li>
          </ul>
        </Aviso>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        <button type="submit" className="boton boton-primario" disabled={enviando || !!datos.falta || faltan.length > 0} aria-describedby="falta-carpeta">Crear video</button>
        <LineaFalta id="falta-carpeta" faltan={faltan} />
      </form>
      {datos.videos.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium">Tus videos desde carpetas</h2>
          <ul className="space-y-3">
            {datos.videos.map((v) => <Tarjeta key={v.id} v={v} recargar={recargar} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

"use client";
import Link from "next/link";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useNombreEstado } from "@/i18n/textos";
import { Aviso, archivo, Barra, Cargando, postJson, useSondeo, LineaFalta } from "./comun";
import { Icono } from "./iconos-secciones";
import { componiendo } from "@/lib/teclado";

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

/** Las formas del video; el nombre y para qué sirve cada una están en «carpeta.formas». */
const FORMAS = ["vertical", "horizontal", "cuadrado"] as const;

/** Navegador de carpetas: subir, entrar, «Usar esta carpeta», o pegar la dirección. */
export function Carpetas({ elegida, elegir }: { elegida: string; elegir: (ruta: string) => void }) {
  const t = useTranslations("carpeta");
  const tc = useTranslations("comun");
  const [ruta, setRuta] = useState("");
  const [pegada, setPegada] = useState("");
  const { datos, error } = useSondeo<Listado>(`/api/carpetas?ruta=${encodeURIComponent(ruta)}`, 60_000);
  const ir = (r: string) => setRuta(r);

  if (elegida)
    return (
      <div className="tarjeta flex flex-wrap items-center justify-between gap-2 p-3">
        <span className="min-w-0 break-all text-sm">{t.rich("elegiste", { nombre: elegida.split(/[\\/]/).pop() ?? "", b: (c) => <strong>{c}</strong> })}</span>
        <button type="button" className="boton" onClick={() => elegir("")}>{tc("cambiar")}</button>
      </div>
    );
  return (
    <div className="tarjeta space-y-2 p-3">
      <div className="flex flex-wrap gap-2">
        {datos?.padre && <button type="button" className="boton" onClick={() => ir(datos.padre!)}>{t("subir")}</button>}
        {datos?.accesos.map((a) => <button key={a.ruta} type="button" className="boton" onClick={() => ir(a.ruta)}>{a.nombre}</button>)}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      {!datos && !error && <Cargando />}
      {datos && (
        <>
          <p className="break-all text-sm font-medium">{datos.nombre}</p>
          <ul className="max-h-64 overflow-y-auto" aria-label={t("carpetas")}>
            {datos.carpetas.map((c) => (
              <li key={c.ruta}>
                <button type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-white/5" onClick={() => ir(c.ruta)}><Icono ruta="carpeta" className="size-4 text-tenue" /> <span className="min-w-0 [overflow-wrap:anywhere]">{c.nombre}</span></button>
              </li>
            ))}
            {!datos.carpetas.length && <li className="px-2 py-1.5 text-sm text-tenue">{t("noHayMas")}</li>}
          </ul>
          {datos.motivo
            ? <p className="text-xs text-tenue">{datos.motivo}</p>
            : <button type="button" className="boton boton-primario" onClick={() => elegir(datos.ruta)}>{t("usarEsta")}</button>}
        </>
      )}
      <div className="flex flex-wrap items-end gap-2 border-t border-borde pt-2">
        <label className="min-w-0 flex-1">
          <span className="etiqueta">{t("pegar")}</span>
          <input className="campo" value={pegada} onChange={(e) => setPegada(e.target.value)} placeholder={t("placeholder")}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || componiendo(e)) return;
              e.preventDefault();
              ir(pegada);
            }} />
        </label>
        <button type="button" className="boton" disabled={!pegada.trim()} onClick={() => ir(pegada)}>{t("ir")}</button>
      </div>
    </div>
  );
}

function Tarjeta({ v, recargar }: { v: Video; recargar: () => Promise<void> }) {
  const t = useTranslations("carpeta");
  const tc = useTranslations("comun");
  const nombreEstado = useNombreEstado();
  const haciendose = v.estado === "pendiente" || v.estado === "corriendo";
  return (
    <li className="tarjeta space-y-2 p-3">
      <p className="text-sm font-medium">{v.carpeta}</p>
      {haciendose && (
        <>
          <p className="text-sm text-tenue" role="status">{v.estado === "pendiente" ? t("enEspera") : v.etapa || nombreEstado(v.estado)}</p>
          <Barra valor={v.progreso} etiqueta={t("avanceDe", { carpeta: v.carpeta })} />
          <button type="button" className="boton" onClick={() => postJson(`/api/trabajos/${v.id}`, { accion: "cancelar" }).then(recargar)}>{tc("cancelar")}</button>
        </>
      )}
      {v.error && <Aviso tipo="error">{v.error}</Aviso>}
      {v.estado === "cancelado" && <p className="text-sm text-tenue">{t("cancelado")}</p>}
      {!haciendose && !v.video && (
        <button type="button" className="boton" onClick={() => fetch(`/api/brag?id=${encodeURIComponent(v.id)}`, { method: "DELETE" }).then(recargar)}>{t("quitar")}</button>
      )}
      {v.video && (
        <>
          <video className="max-h-96 w-full rounded-lg bg-black" controls preload="none" src={archivo(v.video)} poster={v.portada ? archivo(v.portada) : undefined} />
          <a className="boton" href={archivo(v.video, true)}>{tc("descargar")}</a>
          {v.proyecto && <Link className="boton" href={`/proyectos/${v.proyecto}`}>{t("verEnMisVideos")}</Link>}
          {v.texto && (
            <div>
              <p className="etiqueta">{t("textoPublicar")}</p>
              <p className="whitespace-pre-wrap rounded-lg border border-borde p-2 text-sm">{v.texto}</p>
              <button type="button" className="boton mt-2" onClick={() => void navigator.clipboard.writeText(v.texto!)}>{tc("copiarTexto")}</button>
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** «Nuevo video → Desde una carpeta». */
export function DesdeCarpeta() {
  const t = useTranslations("carpeta");
  const { datos, error, recargar } = useSondeo<{ falta: string | null; videos: Video[] }>("/api/brag", 4000, ["trabajos"]);
  const [carpeta, setCarpeta] = useState("");
  const [pedido, setPedido] = useState("");
  const [forma, setForma] = useState<(typeof FORMAS)[number]>("vertical");
  const [segundos, setSegundos] = useState(20);
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  const ocupado = !!datos?.videos.some((v) => v.estado === "pendiente" || v.estado === "corriendo");
  const faltan = [...(carpeta ? [] : [t("falta.carpeta")]), ...(ocupado ? [t("falta.ocupado")] : [])];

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
        <p className="text-sm text-tenue">{t("intro")}</p>
        {datos.falta && <Aviso tipo="alerta">{datos.falta}</Aviso>}
        <section>
          <h2 className="mb-2 font-medium">{t("paso1")}</h2>
          <Carpetas elegida={carpeta} elegir={setCarpeta} />
        </section>
        <section className="space-y-3">
          <h2 className="font-medium">{t("paso2")}</h2>
          <label className="block">
            <span className="etiqueta">{t("cuentalo")}</span>
            <textarea className="campo" rows={3} maxLength={2000} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder={t("placeholderPedido")} />
          </label>
          <fieldset>
            <legend className="etiqueta">{t("forma")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {FORMAS.map((v) => (
                <label key={v} className="opcion-tarjeta p-2">
                  <input type="radio" name="brag-forma" value={v} checked={forma === v} onChange={() => setForma(v)} className="sr-only" />
                  <span className="block text-sm font-medium">{t(`formas.${v}.nombre`)}</span>
                  <span className="block text-xs text-tenue">{t(`formas.${v}.desc`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block">
            <span className="etiqueta">{t("duracion")}</span>
            <select className="campo" value={segundos} onChange={(e) => setSegundos(Number(e.target.value))}>
              {[15, 20, 30].map((n) => <option key={n} value={n}>{t("segundos", { n })}</option>)}
            </select>
          </label>
        </section>
        <Aviso tipo="alerta">
          <p className="font-medium">{t("antes")}</p>
          <ul className="list-disc pl-5">
            <li>{t("gasta")}</li>
            <li>{t("copia")}</li>
            <li>{t("clientes")}</li>
            <li>{t("tarda")}</li>
          </ul>
        </Aviso>
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
        <button type="submit" className="boton boton-primario" disabled={enviando || !!datos.falta || faltan.length > 0} aria-describedby="falta-carpeta">{t("crear")}</button>
        <LineaFalta id="falta-carpeta" faltan={faltan} />
      </form>
      {datos.videos.length > 0 && (
        <section>
          <h2 className="mb-2 font-medium">{t("tusVideos")}</h2>
          <ul className="space-y-3">
            {datos.videos.map((v) => <Tarjeta key={v.id} v={v} recargar={recargar} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

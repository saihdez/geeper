"use client";
/**
 * «Televisor»: los canales en vivo de una lista (la que comparte Xuper TV o cualquier .m3u) se ven aquí, sólo en el
 * navegador: nada se sube a ningún servidor, así la sección es gratis siempre. La lista queda guardada en este
 * navegador; si un link no se puede leer por su propio aviso (CORS), se pega el texto o se elige el archivo.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { componiendo } from "@/lib/teclado";
import type { Canal } from "@/lib/tv";
import { filtrarCanales, gruposDe, leerLista } from "@/lib/tv";
import { Aviso } from "./comun";
import { Vacio } from "./vacio";

/** El tipo que el navegador espera según la dirección del canal, para decidir si puede abrirlo sin probarlo. */
function tipoDe(url: string) {
  return /\.m3u8?(?:[?#]|$)/i.test(url) ? "application/vnd.apple.mpegurl" : "video/mp2t";
}

/** La lista guardada en este navegador: su texto tal cual se pegó (se vuelve a leer al abrir la página). */
const CLAVE = "geeper:tv:listas";

/** La lista que quedó guardada en este navegador; si no hay ninguna, o no se puede leer, empieza vacía. */
function leerGuardado(): string {
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? '""') as string;
  } catch {
    return "";
  }
}

export function Tv() {
  const t = useTranslations("tv.tv");
  const [texto, setTexto] = useState(leerGuardado);
  const [pegado, setPegado] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [elegido, setElegido] = useState<Canal | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);

  const canales = useMemo(() => leerLista(texto), [texto]);
  const filtrados = useMemo(() => filtrarCanales(canales, busqueda), [canales, busqueda]);
  const grupos = useMemo(() => gruposDe(filtrados), [filtrados]);

  function guardar(nuevo: string) {
    setFallo(null);
    setElegido(null);
    setBusqueda("");
    setTexto(nuevo);
  }

  // La lista se queda en este navegador para que siga al volver a la página.
  useEffect(() => {
    try {
      localStorage.setItem(CLAVE, JSON.stringify(texto));
    } catch {
      /* sin almacenamiento: vale para esta visita */
    }
  }, [texto]);

  /** Un link de lista se baja aquí mismo; si su aviso no lo deja, hay que pegar el texto o elegir el archivo. */
  async function traer() {
    const link = pegado.trim();
    if (!link) return;
    setFallo(null);
    try {
      const respuesta = await fetch(link);
      if (!respuesta.ok) throw new Error(String(respuesta.status));
      guardar(await respuesta.text());
    } catch {
      setFallo(t("noEncontrado"));
    }
  }

  function elegirArchivo(archivo: File | undefined) {
    if (!archivo) return;
    const lector = new FileReader();
    lector.onload = () => guardar(String(lector.result ?? ""));
    lector.onerror = () => setFallo(t("noEncontrado"));
    lector.readAsText(archivo);
  }

  function canal(c: Canal) {
    return (
      <li key={c.id}>
        <button type="button" className="boton w-full justify-start gap-2 text-left" onClick={() => setElegido(c)}>
          {c.logo && (
            /* El logo viene de la lista, no de Geeper: se pide tal cual. */
            // eslint-disable-next-line @next/next/no-img-element -- imagen externa de la lista
            <img src={c.logo} alt="" loading="lazy" className="h-6 w-6 shrink-0 rounded object-contain" onError={(e) => { e.currentTarget.hidden = true; }} />
          )}
          <span className="truncate font-medium">{c.nombre}</span>
        </button>
      </li>
    );
  }

  return (
    <div className="space-y-3" onCopy={() => setFallo(null)}>
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <p className="bajada-pagina">{t("intro")}</p>

      <section aria-labelledby="lista" className="tarjeta space-y-2 p-4">
        <h2 id="lista" className="font-medium">{t("pegarLink")}</h2>
        <p className="text-sm text-tenue">{t("comoSacaLaLista")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="link-lista">{t("pegarLink")}</label>
          <input id="link-lista" type="url" inputMode="url" className="campo max-w-md flex-1" value={pegado} placeholder="https://…"
            onChange={(e) => setPegado(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !componiendo(e)) { e.preventDefault(); void traer(); } }} />
          <button type="button" className="boton boton-primario disabled:opacity-45" disabled={!pegado.trim()} onClick={() => void traer()}>{t("traer")}</button>
          <label className="boton cursor-pointer">{t("elegirArchivo")}
            <input type="file" accept=".m3u,.m3u8,text/plain" className="sr-only" onChange={(e) => { const archivo = e.target.files?.[0]; e.target.value = ""; elegirArchivo(archivo); }} />
          </label>
        </div>
        <textarea aria-label={t("pegarLink")} rows={3} value={texto} onChange={(e) => guardar(e.target.value)} className="campo font-mono text-xs" />
        {texto.trim() !== "" && (
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm text-tenue">{t("listaGuardada", { n: canales.length })}</p>
            <button type="button" className="boton" onClick={() => guardar("")}>{t("quitarLista")}</button>
          </div>
        )}
        {fallo && <Aviso tipo="error">{fallo}</Aviso>}
      </section>

      {!canales.length ? (
        <Vacio dibujo="dish" texto={t("vacio")} ejemplo={t("vacioEjemplo")} />
      ) : !filtrados.length ? (
        <Aviso tipo="alerta">{t("nadaQueCoincide")}</Aviso>
      ) : (
        <>
          {elegido && (
            <section aria-labelledby="viendose" className="tarjeta space-y-2 p-3">
              <h2 id="viendose" className="font-medium">{elegido.nombre}</h2>
              {/* Los iPhone y iPad ya abren estos canales solos; a los demás les queda el aviso si no pueden. */}
              {/* El link se puede copiar para probarlo en otro reproductor si éste no lo abre. */}
              <video controls playsInline preload="none" onError={() => setFallo(t("noReproduce", { nombre: elegido.nombre }))} className="aspect-video w-full bg-black">
                <source src={elegido.url} type={tipoDe(elegido.url)} />
              </video>
              <p className="break-all text-xs text-tenue">{elegido.url}</p>
            </section>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="buscar-canal">{t("buscar")}</label>
            <input id="buscar-canal" type="search" className="campo max-w-sm flex-1" value={busqueda} placeholder={t("buscar")} onChange={(e) => setBusqueda(e.target.value)} />
            <p className="text-sm text-tenue">{t("canales", { n: filtrados.length })}</p>
          </div>
          {grupos.map((g) => (
            <section key={g.nombre} aria-labelledby={`grupo-${g.nombre}`} className="space-y-2">
              <h2 id={`grupo-${g.nombre}`} className="titulo-grupo">{g.nombre || t("sinGrupo")}</h2>
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{g.canales.map(canal)}</ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

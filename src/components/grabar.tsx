"use client";
/** «Grabar la pantalla»: grabar, verla y elegir qué hacer con ella (video de demostración, clips o guardarla). */
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { dejarGrabacion } from "@/lib/grabacion-lista";
import { Aviso, Barra } from "./comun";
import { CabeceraEstudio } from "./estudio-comun";
import { Grabador } from "./grabador";

interface Hecha { archivo: File; url: string }

/** El navegador graba sin anotar la duración: ir al final hace que la calcule, y así la barra sirve. */
function medir(v: HTMLVideoElement) {
  if (Number.isFinite(v.duration)) return;
  v.addEventListener("durationchange", () => { v.currentTime = 0; }, { once: true });
  v.currentTime = 1e7;
}

/** Sube la grabación y deja buscando sus mejores momentos; devuelve el trabajo que hay que seguir. */
function subirAClips(f: File, avance: (n: number) => void, fallos: Record<"recibir" | "corte", string>): Promise<string> {
  return new Promise((ok, mal) => {
    const x = new XMLHttpRequest();
    x.open("POST", `/api/clips/subir?${new URLSearchParams({ nombre: f.name })}`);
    x.upload.onprogress = (e) => { if (e.lengthComputable) avance(e.loaded / e.total); };
    x.onerror = () => mal(new Error(fallos.corte));
    x.onload = () => {
      let r: { trabajo?: string; error?: string } = {};
      try { r = JSON.parse(x.responseText) as typeof r; } catch { /* respuesta que no es de Geeper */ }
      if (x.status < 400 && r.trabajo) ok(r.trabajo);
      else mal(new Error(r.error ?? fallos.recibir));
    };
    x.send(f);
  });
}

export function Grabar() {
  const t = useTranslations("grabar");
  const router = useRouter();
  const [hecha, setHecha] = useState<Hecha | null>(null);
  const [guardada, setGuardada] = useState(false);
  const [subida, setSubida] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [borrar, setBorrar] = useState(false);

  useEffect(() => () => { if (hecha) URL.revokeObjectURL(hecha.url); }, [hecha]);
  // Sólo vive en esta pestaña: si se cierra sin usarla, se pierde.
  useEffect(() => {
    if (!hecha || guardada) return;
    const salir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", salir);
    return () => window.removeEventListener("beforeunload", salir);
  }, [hecha, guardada]);

  function lista(archivo: File) {
    setGuardada(false);
    setError(null);
    setBorrar(false);
    setHecha({ archivo, url: URL.createObjectURL(archivo) });
  }

  function hacerDemo() {
    dejarGrabacion(hecha!.archivo);
    router.push("/nuevo?modo=web&fuente=grabacion");
  }

  async function sacarClips() {
    setError(null);
    setSubida(0);
    try {
      const trabajo = await subirAClips(hecha!.archivo, setSubida, { recibir: t("fallas.recibir"), corte: t("fallas.corte") });
      router.push(`/clips?trabajo=${encodeURIComponent(trabajo)}`);
    } catch (e) {
      setError((e as Error).message);
      setSubida(null);
    }
  }

  const ocupado = subida !== null;
  return (
    <section className="space-y-6">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      {!hecha ? (
        <div className="tarjeta max-w-2xl p-5"><Grabador alTerminar={lista} /></div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <video src={hecha.url} controls playsInline className="aspect-video max-h-[60vh] w-full rounded-[10px] bg-black object-contain" onLoadedMetadata={(e) => medir(e.currentTarget)} />
          <div className="space-y-3">
            <h2 className="titulo-grupo">{t("queHacer")}</h2>
            <button type="button" className="opcion-tarjeta w-full p-3 text-left" disabled={ocupado} onClick={hacerDemo}>
              <span className="block text-sm font-medium">{t("demo")}</span>
              <span className="block text-xs text-tenue">{t("demoAyuda")}</span>
            </button>
            <button type="button" className="opcion-tarjeta w-full p-3 text-left" disabled={ocupado} onClick={() => void sacarClips()}>
              <span className="block text-sm font-medium">{t("clips")}</span>
              <span className="block text-xs text-tenue">{t("clipsAyuda")}</span>
            </button>
            {ocupado && <Barra valor={subida} etiqueta={t("subiendo")} />}
            {error && <Aviso tipo="error">{error}</Aviso>}
            <div className="flex flex-wrap gap-2">
              <a className="boton" href={hecha.url} download={hecha.archivo.name} onClick={() => setGuardada(true)}>{t("descargar")}</a>
              {borrar && !guardada ? (
                <button type="button" className="boton text-red-400" disabled={ocupado} onClick={() => setHecha(null)}>{t("siBorrar")}</button>
              ) : (
                <button type="button" className="boton" disabled={ocupado} onClick={() => (guardada ? setHecha(null) : setBorrar(true))}>{t("otra")}</button>
              )}
            </div>
            {borrar && !guardada && <p role="status" className="text-xs text-tenue">{t("sePierde")}</p>}
          </div>
        </div>
      )}
    </section>
  );
}

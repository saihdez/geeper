"use client";
/**
 * «De foto a 3D» (una cosa, una persona, un animal) y «Un lugar en 3D» (lo que se ve en la foto, con
 * profundidad): elegir la foto, elegir cómo y pedirlo. Lo hace ComfyUI con la tarjeta (src/servicios/foto3d.ts).
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { DETALLES_FOTO3D, MODOS_DE_PAGINA, pareceFoto360, type DetalleFoto3d, type ModoFoto3d, type PaginaFoto3d } from "@/lib/foto3d-catalogo";
import { Aviso } from "./comun";
import { CabeceraEstudio, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio, type ImagenBiblioteca, type TrabajoEstudio } from "./estudio-comun";
import { AccionesModelo3d } from "./modelo-3d-acciones";
import { Visor3d, type VistaModelo } from "./visor3d";

const VISTA: Record<ModoFoto3d, VistaModelo> = { objeto: "objeto", forma: "objeto", lugar: "lugar", lugar360: "adentro" };

/** Lo que salió: la foto con «Girarlo», y el visor recién al pulsarlo (cada modelo pesa varios MB). */
function Resultado({ token, trabajo, abierto }: { token: string; trabajo: TrabajoEstudio; abierto: boolean }) {
  const t = useTranslations("media.foto3d");
  const [ver, setVer] = useState(abierto);
  const foto = trabajo.origen[0] ? urlImagen(trabajo.origen[0], true) : undefined;
  return (
    <div className="space-y-3">
      {ver ? <Visor3d src={urlImagen(token)} nombre={trabajo.que} foto={foto} vista={VISTA[trabajo.modo ?? "objeto"]} className="aspect-square sm:aspect-video" /> : (
        <button type="button" onClick={() => setVer(true)} className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-[10px] border border-borde bg-fondo sm:aspect-video">
          {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
          {foto && <img src={foto} alt="" loading="lazy" className="absolute inset-0 size-full object-contain opacity-60" />}
          <span className="boton relative">{t("girarlo")}</span>
        </button>
      )}
      <AccionesModelo3d token={token} />
    </div>
  );
}

export function FotoA3d({ pagina }: { pagina: PaginaFoto3d }) {
  const t = useTranslations("media.foto3d");
  const modos = MODOS_DE_PAGINA[pagina];
  const { datos, error, recargar } = useEstudio(pagina === "objeto" ? "foto3d" : "lugar3d");
  const [imagen, setImagen] = useState<ImagenBiblioteca | null>(null);
  const [modo, setModo] = useState<ModoFoto3d>(modos[0]);
  const [detalle, setDetalle] = useState<DetalleFoto3d>("normal");
  const [liviano, setLiviano] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const listo = datos?.listo.foto3d;
  const bajar = listo ? Math.ceil(listo.porBajar[modo] / 1e8) / 10 : 0;

  function elegir(img: ImagenBiblioteca) {
    setImagen(img);
    setAviso(null);
    // Una panorámica se reconoce por su forma: se propone el modo que le va.
    if (pagina === "lugar") setModo(pareceFoto360(img.ancho, img.alto) ? "lugar360" : "lugar");
  }

  async function crear(img: ImagenBiblioteca) {
    setEnviando(true);
    setAviso(null);
    try {
      await pedirEstudio({ herramienta: pagina === "objeto" ? "foto3d" : "lugar3d", modo, imagen: img.token, detalle, ...(pagina === "objeto" && liviano ? { liviano: "medio" } : {}) });
      setAviso({ tipo: "ok", texto: t("listoPedido") });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  const trabajos = datos?.trabajos ?? [];
  const primero = trabajos.find((x) => x.medios.length > 0)?.id;
  return (
    <section className="space-y-8">
      <CabeceraEstudio titulo={t(`${pagina}.titulo`)} texto={t(`${pagina}.texto`)} />
      <div className="space-y-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
        {listo && !listo.comfyui && <Aviso tipo="alerta">{t.rich("faltaComfy", { enlace: (c) => <Link className="underline" href="/workflows">{c}</Link> })}</Aviso>}
        {imagen ? (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="overflow-hidden rounded-[10px] border border-borde bg-fondo">
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
              <img src={urlImagen(imagen.token)} alt={imagen.nombre} className="mx-auto max-h-[28rem] w-auto object-contain" />
            </div>
            <div className="flex flex-col gap-4">
              <fieldset className="space-y-2">
                <legend className="mb-2 text-sm font-medium">{t("como")}</legend>
                {modos.map((m) => (
                  <label key={m} className={`flex cursor-pointer gap-3 rounded-[10px] border p-3 ${modo === m ? "border-sky-400 bg-sky-950/30" : "border-borde hover:border-white/40"}`}>
                    <input type="radio" name="modo3d" className="mt-1" checked={modo === m} onChange={() => setModo(m)} />
                    <span><span className="block text-sm font-medium">{t(`modos.${m}.titulo`)}</span><span className="block text-xs text-tenue">{t(`modos.${m}.texto`)}</span></span>
                  </label>
                ))}
              </fieldset>
              {modo === "objeto" && (
                <label className="block text-sm font-medium">{t("detalle")}
                  <select className="campo mt-1" value={detalle} onChange={(e) => setDetalle(e.target.value as DetalleFoto3d)}>
                    {DETALLES_FOTO3D.map((d) => <option key={d} value={d}>{t(`detalles.${d}`)}</option>)}
                  </select>
                </label>
              )}
              {pagina === "objeto" && (
                <label className="flex cursor-pointer gap-3 text-sm">
                  <input type="checkbox" className="mt-1" checked={liviano} onChange={(e) => setLiviano(e.target.checked)} />
                  <span><span className="block font-medium">{t("liviano")}</span><span className="block text-xs text-tenue">{t("livianoExplica")}</span></span>
                </label>
              )}
              {modo === "lugar360" && !pareceFoto360(imagen.ancho, imagen.alto) && <Aviso tipo="alerta">{t("noEs360")}</Aviso>}
              <button type="button" className="boton boton-primario justify-center" disabled={enviando || !listo?.comfyui} onClick={() => void crear(imagen)}>{enviando ? t("pidiendo") : t("crear")}</button>
              <button type="button" className="boton justify-center" onClick={() => { setImagen(null); setAviso(null); }}>{t("elegirOtra")}</button>
              <p className="text-xs text-tenue">{t(`tarda.${pagina}`)}{bajar > 0 ? ` ${t("primeraVez", { gb: bajar })}` : ""}</p>
            </div>
          </div>
        ) : (
          <>
            <ElegirImagen titulo={t("eligeFoto")} alElegir={elegir} />
            <p className="text-xs text-tenue">{t(`${pagina}.consejo`)}</p>
          </>
        )}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={trabajos} recargar={recargar} vacio={t(`${pagina}.vacio`)}
        resultado={(token, trabajo) => <Resultado key={token} token={token} trabajo={trabajo} abierto={trabajo.id === primero} />} />
      <p className="text-sm"><Link href="/modelos-3d" className="underline">{t("verTodos")}</Link></p>
    </section>
  );
}

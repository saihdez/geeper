"use client";
/** «Quitar el fondo»: elige una foto y queda sólo la persona o el objeto, en PNG transparente (BiRefNet, CPU). */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Aviso } from "./comun";
import { CabeceraEstudio, CUADRITOS, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio, type ImagenBiblioteca } from "./estudio-comun";

export function QuitarFondo() {
  const t = useTranslations("media.quitarFondo");
  const { datos, error, recargar } = useEstudio("fondo");
  const [imagen, setImagen] = useState<ImagenBiblioteca | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const listo = datos?.listo;

  async function quitar(token: string) {
    setEnviando(true);
    setAviso(null);
    try {
      await pedirEstudio({ herramienta: "fondo", imagen: token });
      setAviso({ tipo: "ok", texto: t("listoPedido") });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="space-y-8">
      <CabeceraEstudio titulo={t("titulo")} texto={t("texto")} />
      <div className="space-y-4 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel p-4">
        {imagen ? (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
            <div className={`overflow-hidden rounded-[10px] border border-borde ${CUADRITOS}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- imagen local de la biblioteca */}
              <img src={urlImagen(imagen.token)} alt={imagen.nombre} className="mx-auto max-h-[28rem] w-auto object-contain" />
            </div>
            <div className="flex flex-col gap-3">
              <p className="text-sm font-medium">{imagen.nombre}</p>
              <button type="button" className="boton boton-primario justify-center" disabled={enviando || listo?.fondo === false} onClick={() => void quitar(imagen.token)}>
                {enviando ? t("pidiendo") : t("quitar")}
              </button>
              <button type="button" className="boton justify-center" onClick={() => { setImagen(null); setAviso(null); }}>{t("elegirOtra")}</button>
              <p className="text-xs text-tenue">{t("seHace")}{listo && !listo.fondoModeloBajado ? ` ${t("primeraVez")}` : ""}</p>
            </div>
          </div>
        ) : (
          <ElegirImagen titulo={t("eligeFoto")} alElegir={setImagen} />
        )}
        {listo?.fondo === false && <Aviso tipo="alerta">{t.rich("preparar", { enlace: (c) => <Link className="underline" href="/sistema">{c}</Link> })}</Aviso>}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={datos?.trabajos ?? []} recargar={recargar} fondoTransparente vacio={t("vacio")} />
    </section>
  );
}

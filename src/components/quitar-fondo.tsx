"use client";
/**
 * «Quitar o cambiar el fondo»: elige una foto y queda sólo la persona o el objeto (PNG transparente), o sobre
 * otro fondo: un color, otra imagen (BiRefNet, procesador) o el que se describa (Qwen Edit, con la tarjeta).
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Aviso } from "./comun";
import { AvisoModelos, CabeceraEstudio, CUADRITOS, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio, type ImagenBiblioteca } from "./estudio-comun";

const FONDOS = ["quitar", "color", "imagen", "describir"] as const;
type Fondo = (typeof FONDOS)[number];

export function QuitarFondo() {
  const t = useTranslations("media.quitarFondo");
  const { datos, error, recargar } = useEstudio("fondo");
  const [imagen, setImagen] = useState<ImagenBiblioteca | null>(null);
  const [fondo, setFondo] = useState<Fondo>("quitar");
  const [color, setColor] = useState("#ffffff");
  const [otra, setOtra] = useState<ImagenBiblioteca | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);
  const listo = datos?.listo;

  const conTarjeta = fondo === "describir";
  const falta = (fondo === "imagen" && !otra) || (conTarjeta && !texto.trim()) || (conTarjeta ? !listo?.wan2gp : listo?.fondo === false);
  const poner = () =>
    fondo === "color" ? { tipo: "color", color } : fondo === "imagen" && otra ? { tipo: "imagen", imagen: otra.token } : conTarjeta ? { tipo: "describir", texto } : undefined;

  async function pedirlo(token: string) {
    setEnviando(true);
    setAviso(null);
    try {
      await pedirEstudio({ herramienta: "fondo", imagen: token, poner: poner() });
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
              <label className="block text-sm font-medium">{t("queFondo")}
                <select className="campo mt-1" value={fondo} onChange={(e) => setFondo(e.target.value as Fondo)}>
                  {FONDOS.map((f) => <option key={f} value={f}>{t(`fondos.${f}`)}</option>)}
                </select>
              </label>
              {fondo === "color" && (
                <label className="flex items-center gap-3 text-sm">{t("color")}
                  <input type="color" className="h-9 w-14 cursor-pointer rounded" value={color} onChange={(e) => setColor(e.target.value)} />
                </label>
              )}
              {fondo === "imagen" && otra && (
                <button type="button" onClick={() => setOtra(null)} className="overflow-hidden rounded-[10px] border border-borde text-left text-xs text-tenue hover:border-white/40">
                  {/* eslint-disable-next-line @next/next/no-img-element -- miniatura local */}
                  <img src={urlImagen(otra.token, true)} alt={otra.nombre} className="h-24 w-full object-cover" />
                  <span className="block p-2">{t("otroFondo")}</span>
                </button>
              )}
              {conTarjeta && (
                <label className="block text-sm font-medium">{t("describe")}
                  <textarea className="campo mt-1" rows={3} maxLength={500} value={texto} placeholder={t("describeEjemplo")} onChange={(e) => setTexto(e.target.value)} />
                </label>
              )}
              <button type="button" className="boton boton-primario justify-center" disabled={enviando || falta} onClick={() => void pedirlo(imagen.token)}>
                {enviando ? t("pidiendo") : fondo === "quitar" ? t("quitar") : t("cambiar")}
              </button>
              <button type="button" className="boton justify-center" onClick={() => { setImagen(null); setAviso(null); }}>{t("elegirOtra")}</button>
              <p className="text-xs text-tenue">{t(conTarjeta ? "conTarjeta" : "seHace")}{!conTarjeta && listo && !listo.fondoModeloBajado ? ` ${t("primeraVez")}` : ""}</p>
            </div>
          </div>
        ) : (
          <ElegirImagen titulo={t("eligeFoto")} alElegir={setImagen} />
        )}
        {imagen && fondo === "imagen" && !otra && <ElegirImagen titulo={t("eligeFondo")} alElegir={setOtra} />}
        {imagen && conTarjeta && <AvisoModelos listo={listo} cual="retoque" />}
        {!conTarjeta && listo?.fondo === false && <Aviso tipo="alerta">{t.rich("preparar", { enlace: (c) => <Link className="underline" href="/sistema">{c}</Link> })}</Aviso>}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {error && <Aviso tipo="error">{t("noSePudoLeer", { error })}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={datos?.trabajos ?? []} recargar={recargar} fondoTransparente vacio={t("vacio")} />
    </section>
  );
}

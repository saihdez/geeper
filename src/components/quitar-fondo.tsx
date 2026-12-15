"use client";
/** «Quitar el fondo»: elige una foto y queda sólo la persona o el objeto, en PNG transparente (BiRefNet, CPU). */
import Link from "next/link";
import { useState } from "react";
import { Aviso } from "./comun";
import { CabeceraEstudio, CUADRITOS, ElegirImagen, pedirEstudio, ResultadosEstudio, urlImagen, useEstudio, type ImagenBiblioteca } from "./estudio-comun";

export function QuitarFondo() {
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
      setAviso({ tipo: "ok", texto: "Listo el pedido: sale abajo en unos segundos." });
      await recargar();
    } catch (e) {
      setAviso({ tipo: "error", texto: (e as Error).message });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="mx-auto max-w-5xl space-y-8">
      <CabeceraEstudio titulo="Quitar el fondo" texto="Deja sólo a la persona o el objeto de una foto, con el fondo transparente. Sirve para portadas, anuncios o para ponerla encima de un video." />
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
                {enviando ? "Pidiendo…" : "Quitar el fondo"}
              </button>
              <button type="button" className="boton justify-center" onClick={() => { setImagen(null); setAviso(null); }}>Elegir otra</button>
              <p className="text-xs text-tenue">Se hace con el procesador, sin la tarjeta de video: tarda unos 15 segundos.{listo && !listo.fondoModeloBajado ? " La primera vez baja el modelo (unos 220 MB)." : ""}</p>
            </div>
          </div>
        ) : (
          <ElegirImagen titulo="Elige la foto" alElegir={setImagen} />
        )}
        {listo?.fondo === false && <Aviso tipo="alerta">Antes hay que preparar el estudio de esta PC: abre <Link className="underline" href="/sistema">Sistema</Link> y sigue los pasos.</Aviso>}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        {error && <Aviso tipo="error">No se pudo leer cómo van: {error}</Aviso>}
      </div>
      <ResultadosEstudio trabajos={datos?.trabajos ?? []} recargar={recargar} fondoTransparente vacio="Todavía no le quitaste el fondo a ninguna foto." />
    </section>
  );
}

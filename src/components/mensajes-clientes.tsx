"use client";
import { useState } from "react";
import { enlaceCorreo, type MensajeCliente, type TipoMensaje } from "@/lib/mensajes-clientes";
import { AVISO_DESPERTANDO, Aviso, postJson } from "./comun";
import { Plegable } from "./plegable";
import { SelectorModelo } from "./selector-modelo";
import { UsarDatos } from "./usar-datos";

const NOMBRE: Record<TipoMensaje, string> = { anuncio: "Anuncio", recordatorio: "Recordatorio", ultimo: "Último aviso" };

function Copiar({ texto, que }: { texto: string; que: string }) {
  const [hecho, setHecho] = useState(false);
  return (
    <button type="button" className="boton py-0.5 text-xs" aria-label={`Copiar ${que}`} onClick={() => void navigator.clipboard.writeText(texto).then(() => setHecho(true), () => setHecho(false))}>
      {hecho ? "Copiado" : "Copiar"}
    </button>
  );
}

function Contenido({ proyectoId }: { proyectoId: string }) {
  const [mensajes, setMensajes] = useState<MensajeCliente[] | null>(null);
  const [pensando, setPensando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [usarDatos, setUsarDatos] = useState(true);
  const [aviso, setAviso] = useState<string | null>(null);
  async function escribir() {
    setPensando(true);
    setError(null);
    try {
      const r = await postJson<{ mensajes: MensajeCliente[]; aviso?: string }>(`/api/proyectos/${proyectoId}/mensajes-clientes`, { usarDatos });
      setMensajes(r.mensajes);
      setAviso(r.aviso ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPensando(false);
    }
  }
  return (
    <>
      <p className="text-sm text-amber-300">Envíalo sólo a quien aceptó recibir tus mensajes.</p>
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="publicacion" />
        <button type="button" className="boton" disabled={pensando} onClick={() => void escribir()}>
          {pensando ? "Pensando…" : mensajes ? "↻ Escribir otra vez" : "Escribir los 3 mensajes"}
        </button>
        {pensando
          ? <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>
          : <span className="text-xs text-tenue">A partir de lo que dice el video. Con la IA de esta PC, usa la tarjeta.</span>}
      </div>
      <UsarDatos para="mensajes" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />
      {error && <Aviso tipo="alerta">{error}</Aviso>}
      {aviso && <Aviso tipo="alerta">{aviso}</Aviso>}
      {mensajes && <p className="text-xs text-tenue">Léelos antes de enviarlos: la IA puede equivocarse.</p>}
      {mensajes?.map((m) => (
        <section key={m.tipo} className="space-y-2 border-t border-borde pt-3 text-sm">
          <h3 className="font-medium">{NOMBRE[m.tipo]}</h3>
          <div className="space-y-1">
            <p className="text-xs text-tenue">Correo</p>
            <p className="font-medium break-words">{m.asunto}</p>
            <p className="whitespace-pre-wrap break-words">{m.correo}</p>
            <div className="flex flex-wrap gap-2">
              <Copiar texto={`${m.asunto}\n\n${m.correo}`} que={`el correo: ${NOMBRE[m.tipo]}`} />
              <a className="boton py-0.5 text-xs" href={enlaceCorreo(m)}>Abrir en mi correo</a>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-tenue">WhatsApp</p>
            <p className="whitespace-pre-wrap break-words">{m.whatsapp}</p>
            <Copiar texto={m.whatsapp} que={`el WhatsApp: ${NOMBRE[m.tipo]}`} />
          </div>
        </section>
      ))}
    </>
  );
}

export function MensajesClientes({ proyectoId }: { proyectoId: string }) {
  return (
    <Plegable titulo="Avisa a tus clientes" detalle="Mensajes listos de correo y WhatsApp para copiar. Geeper no envía nada.">
      <Contenido proyectoId={proyectoId} />
    </Plegable>
  );
}

"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { enlaceCorreo, type MensajeCliente, type TipoMensaje } from "@/lib/mensajes-clientes";
import { AVISO_DESPERTANDO, Aviso, postJson } from "./comun";
import { Plegable } from "./plegable";
import { SelectorModelo } from "./selector-modelo";
import { UsarDatos } from "./usar-datos";

export function Copiar({ texto, que }: { texto: string; que: string }) {
  const t = useTranslations("ajustes.mensajesClientes");
  const [hecho, setHecho] = useState(false);
  return (
    <button type="button" className="boton py-0.5 text-xs" aria-label={t("copiarAria", { que })} onClick={() => void navigator.clipboard.writeText(texto).then(() => setHecho(true), () => setHecho(false))}>
      {hecho ? t("copiado") : t("copiar")}
    </button>
  );
}

function Contenido({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("ajustes.mensajesClientes");
  const nombreTipo = (tipo: TipoMensaje) => t(`tipos.${tipo}`);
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
      <p className="text-sm text-amber-300">{t("envialo")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <SelectorModelo tarea="publicacion" />
        <button type="button" className="boton" disabled={pensando} onClick={() => void escribir()}>
          {pensando ? t("pensando") : mensajes ? t("otraVez") : t("escribir")}
        </button>
        {pensando
          ? <span className="text-xs text-tenue" role="status">{AVISO_DESPERTANDO}</span>
          : <span className="text-xs text-tenue">{t("ayuda")}</span>}
      </div>
      <UsarDatos para="mensajes" proyecto={proyectoId} usar={usarDatos} alCambiar={setUsarDatos} />
      {error && <Aviso tipo="alerta">{error}</Aviso>}
      {aviso && <Aviso tipo="alerta">{aviso}</Aviso>}
      {mensajes && <p className="text-xs text-tenue">{t("leelos")}</p>}
      {mensajes?.map((m) => (
        <section key={m.tipo} className="space-y-2 border-t border-borde pt-3 text-sm">
          <h3 className="font-medium">{nombreTipo(m.tipo)}</h3>
          <div className="space-y-1">
            <p className="text-xs text-tenue">{t("correo")}</p>
            <p className="font-medium break-words">{m.asunto}</p>
            <p className="whitespace-pre-wrap break-words">{m.correo}</p>
            <div className="flex flex-wrap gap-2">
              <Copiar texto={`${m.asunto}\n\n${m.correo}`} que={t("elCorreo", { tipo: nombreTipo(m.tipo) })} />
              <a className="boton py-0.5 text-xs" href={enlaceCorreo(m)}>{t("abrirCorreo")}</a>
            </div>
          </div>
          <div className="space-y-1">
            <p className="text-xs text-tenue">{t("whatsapp")}</p>
            <p className="whitespace-pre-wrap break-words">{m.whatsapp}</p>
            <Copiar texto={m.whatsapp} que={t("elWhatsapp", { tipo: nombreTipo(m.tipo) })} />
          </div>
        </section>
      ))}
    </>
  );
}

export function MensajesClientes({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("ajustes.mensajesClientes");
  return (
    <Plegable titulo={t("titulo")} detalle={t("detalle")}>
      <Contenido proyectoId={proyectoId} />
    </Plegable>
  );
}

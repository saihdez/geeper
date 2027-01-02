"use client";
import { useTranslations } from "next-intl";
import { Aviso } from "./comun";
import { PasosClaveNvidia, useClaveNemotron } from "./clave-nemotron";

/**
 * Nemotron, la IA por internet de Geeper (gratis con una clave de NVIDIA). Se puede pegar la clave la
 * primera vez, probar la que hay, cambiarla por otra o quitarla; la de esta computadora queda de respaldo.
 */
export function IaNemotron() {
  const t = useTranslations("ajustes.iaNemotron");
  const { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar } = useClaveNemotron();

  if (!estado) return null;
  const pedirClave = !estado.configurada || cambiando;
  return (
    <section className="space-y-2" aria-labelledby="titulo-nemotron">
      <h2 id="titulo-nemotron" className="titulo-grupo px-4">{t("titulo")}</h2>
      <div className="space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel px-4 py-3.5 text-sm max-sm:space-y-2 max-sm:py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-block size-2 rounded-full ${estado.configurada ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
          <p className="font-medium">{estado.configurada ? t("conectado") : t("sinClave")}</p>
        </div>
        {estado.configurada ? (
          <p className="text-tenue">
            {t("usa", { pensar: estado.modelos.pensar, rapido: estado.modelos.rapido, origen: estado.origen ? t(`deDonde.${estado.origen}`) : "" })}
          </p>
        ) : (
          <p className="text-tenue">
            {t("sinClaveAyuda")}
          </p>
        )}

        {estado.configurada && !cambiando && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton" disabled={!!ocupado} onClick={() => void probar()}>
              {ocupado === "probar" ? t("probando") : t("probar")}
            </button>
            <button type="button" className="boton" disabled={!!ocupado} onClick={() => { setCambiando(true); setAviso(null); }}>
              {t("cambiar")}
            </button>
            {estado.origen === "geeper" && (
              <button type="button" className="boton" disabled={!!ocupado} onClick={() => void quitar()}>
                {ocupado === "quitar" ? t("quitando") : t("quitar")}
              </button>
            )}
          </div>
        )}

        {pedirClave && (
          <div className="space-y-2">
            <PasosClaveNvidia />
            <form onSubmit={(e) => void guardar(e)} className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="clave-nvidia">{t("claveDe")}</label>
              <input id="clave-nvidia" type="password" autoComplete="off" spellCheck={false}
                className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" placeholder="nvapi-…" value={clave}
                onChange={(e) => setClave(e.target.value)} />
              <button type="submit" className="boton boton-primario" disabled={!!ocupado || !clave.trim()}>{ocupado === "guardar" ? t("probando") : t("guardar")}</button>
              {cambiando && (
                <button type="button" className="boton" disabled={!!ocupado} onClick={() => { setCambiando(false); setClave(""); }}>
                  {t("cancelar")}
                </button>
              )}
            </form>
            {cambiando && estado.origen === "variable" && (
              <p className="text-xs text-tenue">{t("mientrasVariable")}</p>
            )}
          </div>
        )}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        <p className="text-xs text-tenue">{t("seguridad")}</p>
      </div>
    </section>
  );
}

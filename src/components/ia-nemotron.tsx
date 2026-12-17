"use client";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { Aviso, pedir, postJson } from "./comun";

interface Estado { configurada: boolean; origen: "variable" | "geeper" | "desarrollo" | null; modelos: { pensar: string; rapido: string } }
type AvisoNube = { tipo: "ok" | "error" | "alerta"; texto: string };

/** Estado y acciones de la clave de NVIDIA; lo usan Configuración y las Cuentas de ShadyAI. */
export function useClaveNemotron(alCambiar?: () => void) {
  const t = useTranslations("ajustes.iaNemotron");
  const [estado, setEstado] = useState<Estado | null>(null);
  const [clave, setClave] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [ocupado, setOcupado] = useState<"guardar" | "probar" | "quitar" | null>(null);
  const [aviso, setAviso] = useState<AvisoNube | null>(null);

  const cargar = useCallback(() => pedir<Estado>("/api/sistema/nemotron").then(setEstado, () => setEstado(null)), []);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(e?: { preventDefault(): void }) {
    e?.preventDefault();
    setOcupado("guardar");
    setAviso(null);
    try {
      const r = await postJson<{ ok: boolean; aviso?: string }>("/api/sistema/nemotron", { clave });
      setClave("");
      setCambiando(false);
      setAviso(r.aviso ? { tipo: "alerta", texto: r.aviso } : { tipo: "ok", texto: t("guardada") });
      await cargar();
      alCambiar?.();
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(null);
    }
  }

  async function probar() {
    setOcupado("probar");
    setAviso(null);
    try {
      await postJson("/api/sistema/nemotron", { probar: true });
      setAviso({ tipo: "ok", texto: t("funciona") });
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(null);
    }
  }

  async function quitar() {
    setOcupado("quitar");
    setAviso(null);
    await pedir("/api/sistema/nemotron", { method: "DELETE" }).catch(() => {});
    await cargar();
    alCambiar?.();
    setAviso({ tipo: "ok", texto: t("quitada") });
    setOcupado(null);
  }

  return { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar };
}

/** Pasos cortos para sacar la clave gratis. */
export function PasosClaveNvidia() {
  const t = useTranslations("ajustes.iaNemotron.pasos");
  return (
    <ol className="list-decimal space-y-0.5 pl-5 text-tenue">
      <li>
        {t.rich("uno", { enlace: (c) => <a href="https://build.nvidia.com/settings/api-keys" target="_blank" rel="noreferrer" className="underline">{c}</a> })}
      </li>
      <li>{t("dos")}</li>
      <li>{t("tres")}</li>
    </ol>
  );
}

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
      <div className="space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel px-4 py-3.5 text-sm">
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

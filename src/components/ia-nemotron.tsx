"use client";
import { useCallback, useEffect, useState } from "react";
import { Aviso, pedir, postJson } from "./comun";

interface Estado { configurada: boolean; origen: "variable" | "geeper" | "desarrollo" | null; modelos: { pensar: string; rapido: string } }
type AvisoNube = { tipo: "ok" | "error" | "alerta"; texto: string };

const DE_DONDE: Record<NonNullable<Estado["origen"]>, string> = {
  geeper: "La pegaste aquí.",
  desarrollo: "Viene de la configuración de esta computadora. Si pegas otra aquí, Geeper usa la nueva.",
  variable: "Viene de una variable del sistema (GEEPER_NVIDIA_KEY) y manda sobre la que pegues aquí.",
};

/** Estado y acciones de la clave de NVIDIA; lo usan Configuración y las Cuentas de ShadyAI. */
export function useClaveNemotron(alCambiar?: () => void) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [clave, setClave] = useState("");
  const [cambiando, setCambiando] = useState(false);
  const [ocupado, setOcupado] = useState<"guardar" | "probar" | "quitar" | null>(null);
  const [aviso, setAviso] = useState<AvisoNube | null>(null);

  const cargar = useCallback(() => pedir<Estado>("/api/sistema/nemotron").then(setEstado, () => setEstado(null)), []);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado("guardar");
    setAviso(null);
    try {
      const r = await postJson<{ ok: boolean; aviso?: string }>("/api/sistema/nemotron", { clave });
      setClave("");
      setCambiando(false);
      setAviso(r.aviso ? { tipo: "alerta", texto: r.aviso } : { tipo: "ok", texto: "Listo: la clave funciona y Geeper ya usa Nemotron." });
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
      setAviso({ tipo: "ok", texto: "La clave funciona." });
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
    setAviso({ tipo: "ok", texto: "Quité la clave que pegaste." });
    setOcupado(null);
  }

  return { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar };
}

/** Pasos cortos para sacar la clave gratis. */
export function PasosClaveNvidia() {
  return (
    <ol className="list-decimal space-y-0.5 pl-5 text-tenue">
      <li>
        Entra a{" "}
        <a href="https://build.nvidia.com/settings/api-keys" target="_blank" rel="noreferrer" className="underline">build.nvidia.com</a>{" "}
        con tu cuenta (es gratis).
      </li>
      <li>Pulsa «Generate API Key» y copia la clave: empieza con «nvapi-».</li>
      <li>Pégala aquí y pulsa «Guardar». Geeper la prueba antes de usarla.</li>
    </ol>
  );
}

/**
 * Nemotron, la IA por internet de Geeper (gratis con una clave de NVIDIA). Se puede pegar la clave la
 * primera vez, probar la que hay, cambiarla por otra o quitarla; la de esta computadora queda de respaldo.
 */
export function IaNemotron() {
  const { estado, clave, setClave, cambiando, setCambiando, ocupado, aviso, setAviso, guardar, probar, quitar } = useClaveNemotron();

  if (!estado) return null;
  const pedirClave = !estado.configurada || cambiando;
  return (
    <section className="space-y-2" aria-labelledby="titulo-nemotron">
      <h2 id="titulo-nemotron" className="titulo-grupo px-4">Nemotron (IA por internet, gratis)</h2>
      <div className="space-y-3 rounded-[var(--radius-tarjeta)] border border-white/[.06] bg-panel px-4 py-3.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-block size-2 rounded-full ${estado.configurada ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
          <p className="font-medium">{estado.configurada ? "Conectado" : "Sin clave"}</p>
        </div>
        {estado.configurada ? (
          <p className="text-tenue">
            Usa {estado.modelos.pensar} para pensar y {estado.modelos.rapido} para lo rápido. No usa tu tarjeta de video; si no hay
            internet, usa la IA de esta computadora. {estado.origen && DE_DONDE[estado.origen]}
          </p>
        ) : (
          <p className="text-tenue">
            Ahora Geeper usa la IA de esta computadora, que ocupa la tarjeta de video. Con una clave gratis de NVIDIA usa Nemotron,
            que es más capaz y no carga tu tarjeta.
          </p>
        )}

        {estado.configurada && !cambiando && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className="boton" disabled={!!ocupado} onClick={() => void probar()}>
              {ocupado === "probar" ? "Probando…" : "Probar la clave"}
            </button>
            <button type="button" className="boton" disabled={!!ocupado} onClick={() => { setCambiando(true); setAviso(null); }}>
              Cambiar la clave
            </button>
            {estado.origen === "geeper" && (
              <button type="button" className="boton" disabled={!!ocupado} onClick={() => void quitar()}>
                {ocupado === "quitar" ? "Quitando…" : "Quitar la clave"}
              </button>
            )}
          </div>
        )}

        {pedirClave && (
          <div className="space-y-2">
            <PasosClaveNvidia />
            <form onSubmit={(e) => void guardar(e)} className="flex flex-wrap gap-2">
              <label className="sr-only" htmlFor="clave-nvidia">Clave de NVIDIA</label>
              <input id="clave-nvidia" type="password" autoComplete="off" spellCheck={false}
                className="campo min-w-0 flex-1 basis-60 text-base sm:text-sm" placeholder="nvapi-…" value={clave}
                onChange={(e) => setClave(e.target.value)} />
              <button type="submit" className="boton boton-primario" disabled={!!ocupado || !clave.trim()}>{ocupado === "guardar" ? "Probando…" : "Guardar"}</button>
              {cambiando && (
                <button type="button" className="boton" disabled={!!ocupado} onClick={() => { setCambiando(false); setClave(""); }}>
                  Cancelar
                </button>
              )}
            </form>
            {cambiando && estado.origen === "variable" && (
              <p className="text-xs text-tenue">Mientras exista la variable GEEPER_NVIDIA_KEY, Geeper seguirá usando esa.</p>
            )}
          </div>
        )}
        {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
        <p className="text-xs text-tenue">La clave se guarda sólo en esta computadora y nunca se muestra.</p>
      </div>
    </section>
  );
}

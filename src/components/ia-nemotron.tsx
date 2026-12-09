"use client";
import { useCallback, useEffect, useState } from "react";
import { Aviso, pedir, postJson } from "./comun";

interface Estado { configurada: boolean; origen: "variable" | "geeper" | "desarrollo" | null; modelos: { pensar: string; rapido: string } }

/** La IA de Geeper: Nemotron (gratis, con clave de NVIDIA) y la de esta computadora de respaldo. */
export function IaNemotron() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [clave, setClave] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ tipo: "ok" | "error" | "alerta"; texto: string } | null>(null);

  const cargar = useCallback(() => pedir<Estado>("/api/sistema/nemotron").then(setEstado, () => setEstado(null)), []);
  useEffect(() => void cargar(), [cargar]);

  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    setOcupado(true);
    setAviso(null);
    try {
      const r = await postJson<{ ok: boolean; aviso?: string }>("/api/sistema/nemotron", { clave });
      setClave("");
      setAviso(r.aviso ? { tipo: "alerta", texto: r.aviso } : { tipo: "ok", texto: "Listo: Geeper ya piensa con Nemotron." });
      await cargar();
    } catch (err) {
      setAviso({ tipo: "error", texto: err instanceof Error ? err.message : String(err) });
    } finally {
      setOcupado(false);
    }
  }

  async function quitar() {
    setOcupado(true);
    await pedir("/api/sistema/nemotron", { method: "DELETE" }).catch(() => {});
    setAviso(null);
    await cargar();
    setOcupado(false);
  }

  if (!estado) return null;
  return (
    <div className="tarjeta space-y-2 p-3 text-sm">
      <p className="font-medium">La IA de Geeper</p>
      {estado.configurada ? (
        <p className="text-tenue">
          Usa {estado.modelos.pensar} para pensar y {estado.modelos.rapido} para lo rápido. No usa tu tarjeta de video. Si no hay
          internet, usa la IA de esta computadora. Las invitaciones siempre se quedan en esta computadora.
        </p>
      ) : (
        <p className="text-tenue">
          Ahora usa la IA de esta computadora, que ocupa la tarjeta de video. Con una clave gratis de NVIDIA, Geeper usa Nemotron, que
          es más capaz y no carga tu tarjeta. Sácala en{" "}
          <a href="https://build.nvidia.com" target="_blank" rel="noreferrer" className="underline">build.nvidia.com</a> y pégala aquí.
        </p>
      )}
      {estado.origen === "geeper" ? (
        <button type="button" className="text-xs underline" disabled={ocupado} onClick={() => void quitar()}>Quitar la clave</button>
      ) : estado.origen ? (
        <p className="text-xs text-tenue">La clave viene de la configuración de esta computadora.</p>
      ) : (
        <form onSubmit={(e) => void guardar(e)} className="flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="clave-nvidia">Clave de NVIDIA</label>
          <input id="clave-nvidia" type="password" autoComplete="off" className="campo min-w-0 flex-1 text-base sm:text-sm" placeholder="nvapi-…" value={clave} onChange={(e) => setClave(e.target.value)} />
          <button type="submit" className="boton" disabled={ocupado || !clave.trim()}>{ocupado ? "Probando…" : "Guardar"}</button>
        </form>
      )}
      {aviso && <Aviso tipo={aviso.tipo}>{aviso.texto}</Aviso>}
    </div>
  );
}

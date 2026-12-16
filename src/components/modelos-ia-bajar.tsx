"use client";
import { useState } from "react";
import { Aviso, postJson, useSondeo } from "./comun";

interface Grupo { id: string; nombre: string; listos: number; total: number; faltan: string[] }
interface Estado {
  instalado: boolean;
  grupos: Grupo[];
  faltan: number;
  trabajo: { id: string; estado: string; etapa: string | null; error: string | null } | null;
}

const corriendo = (d: Estado | null) => !!d?.trabajo && ["pendiente", "corriendo"].includes(d.trabajo.estado);

/**
 * «Modelos de IA» en Sistema: cuántos están bajados por grupo y un botón para bajar los que faltan de una
 * vez (bajar-modelos.ts). Bajar no usa la tarjeta de video: sólo red y disco.
 */
export function ModelosIaBajar() {
  const { datos, recargar } = useSondeo<Estado>("/api/sistema/modelos", (d) => (corriendo(d) ? 5000 : 60_000));
  const [error, setError] = useState<string | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  if (!datos?.instalado) return null;
  const enCurso = corriendo(datos);
  const t = datos.trabajo;

  async function bajar() {
    setPidiendo(true);
    setError(null);
    try {
      await postJson("/api/sistema/modelos", {});
      await recargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPidiendo(false);
    }
  }

  return (
    <div className="tarjeta space-y-2 p-3 text-sm">
      <p className="font-medium">Modelos de IA</p>
      <p className="text-tenue">
        Los modelos para dibujar, hablar y animar se bajan la primera vez que los usas. Puedes bajarlos todos ahora y así no esperar después.
        No usa la tarjeta de video: sólo internet y espacio en el disco.
      </p>
      <ul className="grid gap-1 sm:grid-cols-2">
        {datos.grupos.map((g) => (
          <li key={g.id} className="min-w-0">
            <span aria-hidden className={g.listos === g.total ? "text-emerald-400" : "text-tenue"}>{g.listos === g.total ? "✓" : "·"}</span>{" "}
            <span className="font-medium">{g.nombre}</span>: <span className="text-tenue">{g.listos} de {g.total} listos</span>
          </li>
        ))}
      </ul>
      {enCurso ? (
        <p role="status" className="text-sky-300">{(t?.etapa ?? "En fila para empezar").replace(/[.…]*$/, ".")} Puedes seguir usando Geeper mientras tanto.</p>
      ) : datos.faltan > 0 ? (
        <>
          <p className="text-tenue">Faltan {datos.faltan}. Pueden ser más de 100 GB: tarda horas según tu internet. Si se corta, al volver a pulsar sigue donde quedó.</p>
          <button type="button" className="boton" disabled={pidiendo} onClick={() => void bajar()}>
            {pidiendo ? "Pidiendo…" : `Bajar los ${datos.faltan} que faltan`}
          </button>
        </>
      ) : (
        <p className="text-emerald-400">Tienes todos los modelos listos.</p>
      )}
      {t?.estado === "fallido" && !enCurso && t.error && <Aviso tipo="alerta">La última descarga no terminó: {t.error}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
